#!/usr/bin/env node
/**
 * Public-API native checkout E2E. It proves the buyer path has no ERC-20
 * approval: quote -> registration signature -> one native-value transaction ->
 * API receipt verification.
 *
 *   node scripts/native-checkout-e2e.mjs \
 *     --api https://tapeid.xyz \
 *     --deployment deployments/sepolia-demo.json
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, encodeFunctionData, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
};
const api = arg('api', 'https://tapeid.xyz').replace(/\/$/, '');
const deployment = JSON.parse(readFileSync(resolve(root, arg('deployment', 'deployments/sepolia-demo.json')), 'utf8'));
const template = arg('template', 'agent-spend');
const requestedLabel = arg('label', '');
const keyPath = resolve(
  root,
  process.env.TAPEID_DEPLOYER_KEY_FILE ?? '.secrets/deployer.txt',
);
const key = readFileSync(keyPath, 'utf8').match(/0x[0-9a-fA-F]{64}/)?.[0];
if (!key) throw new Error('missing deployer key');
const account = privateKeyToAccount(key);
const chain = {
  id: deployment.chain.chainId,
  name: deployment.chain.name,
  nativeCurrency:
    deployment.chain.chainId === 97
      ? { name: 'Test BNB', symbol: 'tBNB', decimals: 18 }
      : deployment.chain.chainId === 56
        ? { name: 'BNB', symbol: 'BNB', decimals: 18 }
        : { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [deployment.chain.rpcUrl] } },
};
const publicClient = createPublicClient({ chain, transport: http(deployment.chain.rpcUrl) });
const wallet = createWalletClient({ account, chain, transport: http(deployment.chain.rpcUrl) });

const CHECKOUT_ABI = [
  {
    type: 'function',
    name: 'purchase',
    stateMutability: 'payable',
    inputs: [
      {
        name: 'order',
        type: 'tuple',
        components: [
          { name: 'buyer', type: 'address' },
          { name: 'label', type: 'string' },
          { name: 'paymentToken', type: 'address' },
          { name: 'treasury', type: 'address' },
          { name: 'paymentAmount', type: 'uint256' },
          { name: 'circuitsHash', type: 'bytes32' },
          { name: 'deadline', type: 'uint256' },
        ],
      },
      { name: 'registerDeadline', type: 'uint256' },
      { name: 'registerSignature', type: 'bytes' },
      { name: 'quoteSignature', type: 'bytes' },
      {
        name: 'circuits',
        type: 'tuple[]',
        components: [
          { name: 'netlist', type: 'bytes' },
          { name: 'nIn', type: 'uint32' },
          { name: 'nOut', type: 'uint32' },
        ],
      },
    ],
    outputs: [{ name: 'node', type: 'bytes32' }, { name: 'circuitIds', type: 'uint256[]' }],
  },
];

async function request(path, init) {
  const response = await fetch(`${api}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`${path} HTTP ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

const suffix = Date.now().toString(36).slice(-6);
const label = requestedLabel || `native${suffix}`;
const quote = (
  await request('/v1/packages/quote', {
    method: 'POST',
    body: JSON.stringify({ label, owner: account.address, templates: [template] }),
  })
).data;
const registerDeadline = Math.floor(Date.now() / 1000) + 15 * 60;
const prepared = (
  await request(`/v1/packages/quotes/${quote.id}/checkout`, {
    method: 'POST',
    body: JSON.stringify({ owner: account.address, registerDeadline }),
  })
).data;
if (prepared.paymentMode !== 'native' || prepared.paymentToken !== '0x0000000000000000000000000000000000000000') {
  throw new Error('checkout is not using native payment');
}

const registerSignature = await account.signTypedData({
  domain: prepared.registerTypedData.domain,
  types: {
    Register: [
      { name: 'label', type: 'string' },
      { name: 'owner', type: 'address' },
      { name: 'deadline', type: 'uint256' },
    ],
  },
  primaryType: 'Register',
  message: {
    label: prepared.registerTypedData.message.label,
    owner: prepared.registerTypedData.message.owner,
    deadline: BigInt(prepared.registerTypedData.message.deadline),
  },
});

const data = encodeFunctionData({
  abi: CHECKOUT_ABI,
  functionName: 'purchase',
  args: [
    {
      buyer: prepared.order.buyer,
      label: prepared.order.label,
      paymentToken: prepared.order.paymentToken,
      treasury: prepared.order.treasury,
      paymentAmount: BigInt(prepared.order.paymentAmount),
      circuitsHash: prepared.order.circuitsHash,
      deadline: BigInt(prepared.order.deadline),
    },
    BigInt(prepared.registerDeadline),
    registerSignature,
    prepared.quoteSignature,
    prepared.circuits,
  ],
});
const hash = await wallet.sendTransaction({
  to: prepared.to,
  data,
  value: BigInt(prepared.value),
});
const receipt = await publicClient.waitForTransactionReceipt({ hash });
if (receipt.status !== 'success') throw new Error(`native checkout reverted: ${hash}`);
const settled = (
  await request(`/v1/packages/quotes/${quote.id}/settle`, {
    method: 'POST',
    body: JSON.stringify({ owner: account.address, txHash: hash }),
  })
).data;

console.log(
  JSON.stringify(
    {
      label,
      fullName: settled.fullName,
      owner: account.address,
      txHash: hash,
      circuitIds: settled.circuitIds,
      template,
      paymentMode: prepared.paymentMode,
      platformPaymentWei: prepared.paymentAmount,
      transactionValueWei: prepared.value,
      approvalTransactions: 0,
    },
    null,
    2,
  ),
);
