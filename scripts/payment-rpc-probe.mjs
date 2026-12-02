#!/usr/bin/env node
/**
 * Probe whether the public RPCs can serve the payment-stamp scans before the
 * indexer is built around them.
 *
 *   node scripts/payment-rpc-probe.mjs
 *
 * For each chain (Robinhood 4663 / USDG, Base 8453 / USDC) it asks for
 * stablecoin Transfer logs filtered by a `from` address topic over growing
 * block ranges, and records what breaks and when. The indexer's safe chunk
 * size comes from this table, not from a guess.
 *
 * Conclusions from the 2026-10-02 run (re-run after changing any endpoint):
 *   - viem's getLogs DROPS a plain `topics` argument (sends "topics":[]) — the
 *     query degrades to address-only and trips the 10k-log server cap. Use
 *     raw `client.request({ method: 'eth_getLogs' })` instead; that is what
 *     this probe and the scanner do.
 *   - Robinhood rpc.mainnet.chain.robinhood.com: two-topic queries answered at
 *     1M-block ranges (empty result for a from-address with no history, which
 *     still proves the query shape is accepted). Scanner chunk: 1M.
 *   - Base mainnet.base.org: "eth_getLogs is limited to a 2,000 range" — 2000
 *     works (HTTP 200). Scanner chunk: 2000. (drpc/publicnode/1rpc free tiers
 *     refuse topic-filtered getLogs or demand tokens; llamarpc was 525.)
 *
 * Set TAPEID_PROBE_FROM (or pass --from) to an address with outgoing
 * stablecoin history to probe against. There is no default: the probe must be
 * pointed at an address chosen for this run.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createPublicClient, http } from 'viem';
import { base } from 'viem/chains';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');
const chains = JSON.parse(readFileSync(resolve(repoRoot, 'config/chains.json'), 'utf8'));

const TRANSFER_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const RANGES = [2_000, 10_000, 100_000, 1_000_000];

const TARGETS = [
  {
    name: 'robinhood',
    chainId: 4663,
    rpcUrl: process.env.ROBINHOOD_RPC_URL ?? 'https://rpc.mainnet.chain.robinhood.com',
    // chains.json l2.usdc holds USDG (see stablecoinNote there).
    token: chains.l2.usdc,
  },
  {
    name: 'base',
    chainId: 8453,
    rpcUrl: process.env.BASE_RPC_URL ?? 'https://mainnet.base.org',
    // Canonical native USDC on Base.
    token: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  },
];

const fromIndex = process.argv.indexOf('--from');
const probeFromRaw =
  process.env.TAPEID_PROBE_FROM ?? (fromIndex !== -1 ? process.argv[fromIndex + 1] : undefined);
if (!probeFromRaw) {
  console.error(
    'no probe address: set TAPEID_PROBE_FROM or pass --from <address> (an address with outgoing stablecoin history)',
  );
  process.exit(1);
}
const PROBE_FROM = probeFromRaw.toLowerCase();

function padTopic(address) {
  return '0x' + address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

function describeError(error) {
  const message = String(error?.message ?? error ?? '').replace(/\s+/g, ' ').slice(0, 140);
  const code = error?.code ? `${error.code} ` : '';
  return `${code}${message}`;
}

for (const target of TARGETS) {
  const client = createPublicClient({
    chain: target.name === 'base' ? base : { id: target.chainId, network: target.name },
    transport: http(target.rpcUrl),
  });

  console.log(`\n=== ${target.name} (${target.chainId}) via ${target.rpcUrl}`);
  console.log(`    token ${target.token}, from-topic ${PROBE_FROM}`);

  let head;
  try {
    head = await client.getBlockNumber();
    console.log(`    head block ${head}`);
  } catch (error) {
    console.log(`    FAIL getBlockNumber: ${describeError(error)}`);
    continue;
  }

  for (const range of RANGES) {
    const fromBlock = head - BigInt(range) > 0n ? head - BigInt(range) : 0n;
    const started = Date.now();
    try {
      // Raw JSON-RPC: viem's typed getLogs drops plain `topics` (see header).
      const logs = await client.request({
        method: 'eth_getLogs',
        params: [
          {
            address: target.token,
            topics: [TRANSFER_TOPIC, padTopic(PROBE_FROM)],
            fromBlock: `0x${fromBlock.toString(16)}`,
            toBlock: `0x${head.toString(16)}`,
          },
        ],
      });
      const ms = Date.now() - started;
      console.log(`    ok   ${String(range).padStart(9)} blocks  ${String(logs.length).padStart(4)} logs  ${ms} ms`);
    } catch (error) {
      const ms = Date.now() - started;
      console.log(`    FAIL ${String(range).padStart(9)} blocks  ${ms} ms  ${describeError(error)}`);
    }
  }

  // Timestamp lookups: the indexer needs one per scanned block that has logs.
  const started = Date.now();
  try {
    const block = await client.getBlock({ blockNumber: head });
    console.log(
      `    ok   getBlock(head) ${Date.now() - started} ms  timestamp ${new Date(Number(block.timestamp) * 1000).toISOString()}`,
    );
  } catch (error) {
    console.log(`    FAIL getBlock(head): ${describeError(error)}`);
  }
}
