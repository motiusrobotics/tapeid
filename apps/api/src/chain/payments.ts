import { createPublicClient, http, type Address, type Chain, type Hex, type PublicClient } from 'viem';
import { base, bsc } from 'viem/chains';
import type { TapeidConfig, PaymentChainInfo } from '@tapeid/core';
import type { PaymentChainScanner, StoredPaymentTransfer } from '../deps.js';

/**
 * The payment-stamp scanner. Same boundary discipline as chain/registry.ts:
 * viem types stay inside this module, the rest of the app sees
 * PaymentChainScanner.
 *
 * Two hard-won facts from scripts/payment-rpc-probe.mjs (2026-10-02) shape it:
 *   - viem's typed getLogs DROPS a plain `topics` argument (sends
 *     "topics":[]), degrading the query to address-only and tripping the
 *     server's 10k-log cap. So every getLogs here is a raw
 *     `client.request({ method: 'eth_getLogs' })`.
 *   - Each chain's `scanChunkBlocks` (2000 for public BNB Chain RPCs) is the largest
 *     range its RPC answered in the probe; errors halve the chunk as a retry.
 */

const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const MIN_CHUNK = 512;

function padTopic(address: Address): Hex {
  return ('0x' + address.toLowerCase().replace(/^0x/, '').padStart(64, '0')) as Hex;
}

function topicAddress(topic: Hex | undefined): string {
  if (!topic) return '';
  return ('0x' + topic.slice(-40)).toLowerCase();
}

interface RawTransferLog {
  address: string;
  topics: string[];
  data: string;
  blockNumber: string;
  transactionHash: string;
  logIndex: string;
}

export interface PaymentScannerOptions {
  config: TapeidConfig;
  /** Overrides the configured chains (tests point them at a local node). */
  chainsOverride?: PaymentChainInfo[];
}

export function createPaymentScanner(options: PaymentScannerOptions): PaymentChainScanner {
  const chainInfos = options.chainsOverride ?? options.config.chains.payments?.chains ?? [];
  if (chainInfos.length === 0) {
    throw new Error(
      'config/chains.json has no payments block; the payment-stamp scanner needs at least one chain',
    );
  }

  const clients = new Map<number, PublicClient>();
  const blockTimestamps = new Map<number, Map<number, number>>();

  const clientFor = (chain: PaymentChainInfo) => {
    const existing = clients.get(chain.chainId);
    if (existing) return existing;
    const definition: Chain =
      chain.chainId === base.id
        ? base
        : chain.chainId === bsc.id
          ? bsc
          : {
            id: chain.chainId,
            name: chain.name,
            nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
            rpcUrls: { default: { http: [chain.rpcUrl ?? chain.rpcDefault] } },
            testnet: false,
          };
    const client = createPublicClient({
      chain: definition,
      transport: http(chain.rpcUrl ?? chain.rpcDefault),
    });
    clients.set(chain.chainId, client);
    return client;
  };

  const infoFor = (chainId: number): PaymentChainInfo => {
    const info = chainInfos.find((candidate) => candidate.chainId === chainId);
    if (!info) throw new Error(`no payment chain configured for chain id ${chainId}`);
    return info;
  };

  async function blockTimestamp(chainId: number, blockNumber: number): Promise<number> {
    let cache = blockTimestamps.get(chainId);
    if (!cache) {
      cache = new Map();
      blockTimestamps.set(chainId, cache);
    }
    const hit = cache.get(blockNumber);
    if (hit !== undefined) return hit;
    const block = await clientFor(infoFor(chainId)).getBlock({
      blockNumber: BigInt(blockNumber),
    });
    const timestamp = Number(block.timestamp);
    cache.set(blockNumber, timestamp);
    return timestamp;
  }

  async function getLogs(
    chain: PaymentChainInfo,
    token: Address,
    fromTopic: Hex,
    fromBlock: number,
    toBlock: number,
  ): Promise<RawTransferLog[]> {
    const client = clientFor(chain);
    let chunk = chain.scanChunkBlocks;
    let start = fromBlock;
    const all: RawTransferLog[] = [];
    while (start <= toBlock) {
      const end = Math.min(start + chunk - 1, toBlock);
      const result = (await client
        .request({
          method: 'eth_getLogs',
          params: [
            {
              address: token,
              topics: [TRANSFER_TOPIC, fromTopic],
              fromBlock: `0x${start.toString(16)}`,
              toBlock: `0x${end.toString(16)}`,
            },
          ],
        })
        .catch(async (error: unknown) => {
          // Halve the chunk and retry the same window; the probe showed the
          // failure mode is range size, not the query shape.
          if (chunk > MIN_CHUNK) {
            return { retried: true as const, error };
          }
          throw error;
        })) as unknown as { retried?: true } | { result?: RawTransferLog[] };
      if (result && 'retried' in result) {
        chunk = Math.max(MIN_CHUNK, Math.floor(chunk / 2));
        continue;
      }
      const logs = (result as { result?: RawTransferLog[] }).result ?? [];
      all.push(...logs);
      start = end + 1;
    }
    return all;
  }

  return {
    async headBlock(chainId) {
      const info = infoFor(chainId);
      return Number(await clientFor(info).getBlockNumber());
    },

    async scanRange(input) {
      const info = infoFor(input.chainId);
      const logs = await getLogs(
        info,
        input.token,
        padTopic(input.fromAddress),
        input.fromBlock,
        input.toBlock,
      );
      const token = input.token.toLowerCase();
      const decoded: Array<Omit<StoredPaymentTransfer, 'from'>> = [];
      for (const log of logs) {
        if (log.address?.toLowerCase() !== token) continue;
        if (log.topics?.[0] !== TRANSFER_TOPIC) continue;
        decoded.push({
          chainId: input.chainId,
          txHash: log.transactionHash as Hex,
          logIndex: parseInt(log.logIndex, 16),
          to: topicAddress(log.topics[2] as Hex | undefined) as Address,
          token: token as Address,
          valueBaseUnits: BigInt(log.data).toString(),
          blockNumber: parseInt(log.blockNumber, 16),
          timestamp: await blockTimestamp(input.chainId, parseInt(log.blockNumber, 16)),
        });
      }
      return decoded;
    },
  };
}
