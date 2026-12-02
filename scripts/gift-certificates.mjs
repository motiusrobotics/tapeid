#!/usr/bin/env node
/**
 * Genesis gift packs: tape out one rule-certificate circuit per recipient from
 * the project wallet, then hand each circuit NFT to its recipient.
 *
 *   node scripts/gift-certificates.mjs --list gifts.json            # plan only, reads the chain
 *   node scripts/gift-certificates.mjs --list gifts.json --send     # buys NAND, tapes out, transfers
 *
 * gifts.json: [{ "x": "@someone", "wallet": "0x…" }, …]  (entries without a wallet are skipped;
 * give those people a name through config/invitations.json instead.)
 *
 * The project key is read from .secrets/project.txt (git-ignored) or --key-file.
 * Every step is logged to deployments/gifts.json, so a rerun skips wallets that
 * already received a circuit. Test ONE transfer first (--limit 1): circuit NFTs
 * are assumed to be standard ERC-721 tokens on the processor.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, formatEther, http, isAddress } from 'viem';
import { bsc, bscTestnet } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';
import {
  createTapeoutReader,
  mintNandTx,
  spendCircuit,
  tapeoutTx,
  transferCircuitTx,
} from '../packages/circuit/dist/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};
const send = process.argv.includes('--send');
const listPath = arg('list');
if (!listPath) throw new Error('--list gifts.json is required');
const limit = Number(arg('limit', '1000000'));

const chains = JSON.parse(readFileSync(resolve(repoRoot, 'config/chains.json'), 'utf8'));
const t = chains.tapeout;
const processor = arg('processor', process.env.TAPEID_RULES_PROCESSOR ?? t?.processor);
if (!processor || !isAddress(processor)) throw new Error('no TapeID processor: set tapeout.processor in config/chains.json or pass --processor');
const chain = t.chainId === 97 ? bscTestnet : bsc;
const rpcUrl = arg('rpc', process.env.BSC_RPC_URL ?? chains.l2.rpcDefault);

const keyText = readFileSync(arg('key-file', resolve(repoRoot, '.secrets/project.txt')), 'utf8').match(/0x[0-9a-fA-F]{64}/)?.[0];
if (!keyText) throw new Error('no project key');
const account = privateKeyToAccount(keyText);
const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
const wallet = createWalletClient({ account, chain, transport: http(rpcUrl) });
const reader = createTapeoutReader({ chainId: chain.id, rpcUrl });

const logPath = resolve(repoRoot, 'deployments/gifts.json');
const log = existsSync(logPath) ? JSON.parse(readFileSync(logPath, 'utf8')) : [];
const save = () => writeFileSync(logPath, JSON.stringify(log, null, 2) + '\n');
const done = new Set(log.filter((row) => row.transferTx).map((row) => row.wallet.toLowerCase()));

const recipients = JSON.parse(readFileSync(resolve(listPath), 'utf8'))
  .filter((row) => row.wallet && isAddress(row.wallet) && !done.has(row.wallet.toLowerCase()))
  .slice(0, limit);

const circuit = spendCircuit();
const prices = await reader.prices(processor);
const held = await reader.nandBalance(prices.transistors, account.address);
const need = BigInt(recipients.length * circuit.stats.gates);
const buy = need > held ? need - held : 0n;
const cost = buy * prices.mintPriceWei + (buy > 0n ? prices.protocolFeeWei : 0n) + BigInt(recipients.length) * prices.tapeoutFeeWei;
const balance = await publicClient.getBalance({ address: account.address });

console.log('Genesis gift packs');
console.log(`  processor   ${processor} (chain ${chain.id})`);
console.log(`  from        ${account.address}  balance ${formatEther(balance)} BNB`);
console.log(`  recipients  ${recipients.length} (already gifted: ${done.size})`);
console.log(`  NAND        need ${need}, hold ${held}, buy ${buy}`);
console.log(`  cost        ~${formatEther(cost)} BNB plus gas`);
if (!send) {
  console.log('\nplan only. Add --send to do it (try --limit 1 first).');
  process.exit(0);
}

const sendTx = async (tx) => {
  const hash = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: BigInt(tx.value) });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`transaction ${hash} reverted`);
  return hash;
};

if (buy > 0n) {
  const hash = await sendTx(mintNandTx({ chainId: chain.id, transistors: prices.transistors, amount: Number(buy), mintPriceWei: prices.mintPriceWei, protocolFeeWei: prices.protocolFeeWei }));
  console.log(`  bought ${buy} NAND   ${hash}`);
}

for (const person of recipients) {
  const row = { x: person.x ?? null, wallet: person.wallet, at: new Date().toISOString() };
  log.push(row);
  row.tapeoutTx = await sendTx(tapeoutTx({ chainId: chain.id, processor, netlist: circuit.netlist, tapeoutFeeWei: prices.tapeoutFeeWei }));
  const id = await reader.circuitIdFromTx(processor, row.tapeoutTx);
  if (id === null) {
    save();
    throw new Error(`taped out (${row.tapeoutTx}) but no circuit id in the receipt; transfer it by hand and record it`);
  }
  row.circuitId = id.toString();
  save();
  row.transferTx = await sendTx(transferCircuitTx({ chainId: chain.id, processor, from: account.address, to: person.wallet, circuitId: id }));
  save();
  console.log(`  ${person.x ?? person.wallet}  circuit #${row.circuitId}  ${row.transferTx}`);
}
console.log(`\nrecorded in deployments/gifts.json`);
