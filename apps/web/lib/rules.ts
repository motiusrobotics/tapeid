import type { Hex } from 'viem';

const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const ZERO_TOPIC = `0x${'0'.repeat(64)}`;

/** The circuit id a tape-out minted: the NFT Transfer from the zero address. */
export function circuitIdFromLogs(
  processor: string,
  logs: Array<{ address: string; topics: Hex[] }>,
): string | null {
  for (const log of logs) {
    if (log.address.toLowerCase() !== processor.toLowerCase()) continue;
    if (log.topics.length !== 4 || log.topics[0] !== TRANSFER_TOPIC || log.topics[1] !== ZERO_TOPIC) continue;
    return BigInt(log.topics[3]).toString();
  }
  return null;
}

