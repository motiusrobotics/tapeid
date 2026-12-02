#!/usr/bin/env node
/**
 * Real local-chain identity-package E2E:
 *
 * quote -> wallet approval -> atomic name + circuit checkout -> API receipt
 * verification -> signed card publication -> circuit evaluation -> package
 * listing -> atomic whole-package purchase.
 */
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  http,
  parseUnits,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  cardDataUri,
  cardTextSignaturePayload,
  namehash,
  ERC8004_CARD_TYPE,
} from '../packages/core/dist/index.js';

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  if (fallback !== undefined) return fallback;
  throw new Error(`missing --${name}`);
}

const rpc = arg('rpc');
const api = arg('api').replace(/\/$/, '');
const registry = arg('registry');
const registrar = arg('registrar');
const checkout = arg('checkout');
const market = arg('market');
const token = arg('token');
const processor = arg('processor');
const label = arg('label', 'packageflow');
const seller = privateKeyToAccount(arg('seller-key'));
const buyer = privateKeyToAccount(arg('buyer-key'));
const admin = privateKeyToAccount(arg('admin-key'));

const chain = {
  id: 31337,
  name: 'Anvil',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [rpc] } },
};
const publicClient = createPublicClient({ chain, transport: http(rpc) });
const wallet = (account) => createWalletClient({ account, chain, transport: http(rpc) });

async function request(path, init) {
  const response = await fetch(`${api}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`${path} HTTP ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

async function mined(hash) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`transaction reverted: ${hash}`);
  return receipt;
}

const ERC20_ABI = [
  { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'transfer', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [{ type: 'bool' }] },
];
const APPROVAL_ABI = [
  { type: 'function', name: 'setApprovalForAll', stateMutability: 'nonpayable', inputs: [{ name: 'operator', type: 'address' }, { name: 'approved', type: 'bool' }], outputs: [] },
];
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
const MARKET_ABI = [
  {
    type: 'function',
    name: 'listPackage',
    stateMutability: 'payable',
    inputs: [
      { name: 'nameRegistry', type: 'address' },
      { name: 'nameTokenId', type: 'uint256' },
      { name: 'paymentToken', type: 'address' },
      { name: 'price', type: 'uint256' },
      { name: 'expiresAt', type: 'uint64' },
      {
        name: 'circuits',
        type: 'tuple[]',
        components: [
          { name: 'processor', type: 'address' },
          { name: 'circuitId', type: 'uint256' },
        ],
      },
    ],
    outputs: [{ name: 'listingId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'buyPackage',
    stateMutability: 'payable',
    inputs: [{ name: 'listingId', type: 'uint256' }],
    outputs: [],
  },
];

const config = (await request('/v1/config')).data;
const payment = config.payment;
if (!payment || !config.l2Registry || !config.packageCheckout || !config.packageMarket) {
  throw new Error('local package configuration is incomplete');
}

const quoteResponse = await request('/v1/packages/quote', {
  method: 'POST',
  body: JSON.stringify({ label, owner: seller.address, templates: ['agent-spend'] }),
});
const quote = quoteResponse.data;

const registerDeadline = Math.floor(Date.now() / 1000) + 15 * 60;
const preparedResponse = await request(`/v1/packages/quotes/${quote.id}/checkout`, {
  method: 'POST',
  body: JSON.stringify({ owner: seller.address, registerDeadline }),
});
const prepared = preparedResponse.data;
const registerSignature = await seller.signTypedData({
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

if (prepared.paymentMode !== 'native') {
  await mined(
    await wallet(admin).writeContract({
      address: token,
      abi: ERC20_ABI,
      functionName: 'transfer',
      args: [seller.address, BigInt(prepared.paymentAmount)],
    }),
  );
  await mined(
    await wallet(seller).writeContract({
      address: token,
      abi: ERC20_ABI,
      functionName: 'approve',
      args: [checkout, BigInt(prepared.paymentAmount)],
    }),
  );
}
const checkoutData = encodeFunctionData({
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
const checkoutTx = await wallet(seller).sendTransaction({
  to: checkout,
  data: checkoutData,
  value: BigInt(prepared.value),
});
await mined(checkoutTx);
const settled = (
  await request(`/v1/packages/quotes/${quote.id}/settle`, {
    method: 'POST',
    body: JSON.stringify({ owner: seller.address, txHash: checkoutTx }),
  })
).data;

const fullName = settled.fullName;
const card = {
  type: ERC8004_CARD_TYPE,
  name: fullName,
  description: 'Package E2E agent',
  image: 'ipfs://package-e2e',
  services: [],
  x402Support: false,
  active: true,
  registrations: [],
  tapeid: {
    cardVersion: 1,
    circuits: quote.circuits.map((entry, index) => ({
      role: entry.role,
      template: entry.template,
      chainId: 31337,
      processor,
      circuitId: settled.circuitIds[index],
      active: true,
    })),
    rules: {
      template: 'agent-spend',
      chainId: 31337,
      processor,
      circuitId: settled.circuitIds[0],
      unitUsd: 10,
      dailyBudgetUsd: 100,
      payees: [buyer.address.toLowerCase()],
    },
  },
};
const expiration = Math.floor(Date.now() / 1000) + 15 * 60;
const cardSignature = await seller.signMessage({
  message: {
    raw: cardTextSignaturePayload({
      registry,
      node: namehash(fullName),
      key: 'tapeid.card',
      value: cardDataUri(card),
      expiration,
    }),
  },
});
await request(`/v1/names/${label}/card`, {
  method: 'PUT',
  body: JSON.stringify({
    card,
    expiration,
    signer: seller.address,
    signature: cardSignature,
  }),
});

const packageView = await request(`/v1/packages/${label}`);
if (packageView.data.package.circuits.length !== 1) throw new Error('package was not published');
const decision = await request(`/v1/packages/${label}/evaluate`, {
  method: 'POST',
  body: JSON.stringify({
    role: 'payment',
    payment: { amountUsd: 20, spentTodayUsd: 0, payee: buyer.address },
  }),
});
if (decision.data.decision !== 'allow') throw new Error(`unexpected package decision: ${decision.data.decision}`);

for (const target of [registry, processor]) {
  await mined(
    await wallet(seller).writeContract({
      address: target,
      abi: APPROVAL_ABI,
      functionName: 'setApprovalForAll',
      args: [market, true],
    }),
  );
}
const price = parseUnits('25', payment.tokenDecimals);
const listingTx = await wallet(seller).writeContract({
  address: market,
  abi: MARKET_ABI,
  functionName: 'listPackage',
  args: [
    registry,
    BigInt(namehash(fullName)),
    token,
    price,
    BigInt(Math.floor(Date.now() / 1000) + 86400),
    [{ processor, circuitId: BigInt(settled.circuitIds[0]) }],
  ],
});
await mined(listingTx);

await mined(
  await wallet(admin).writeContract({
    address: token,
    abi: ERC20_ABI,
    functionName: 'transfer',
    args: [buyer.address, price],
  }),
);
await mined(
  await wallet(buyer).writeContract({
    address: token,
    abi: ERC20_ABI,
    functionName: 'approve',
    args: [market, price],
  }),
);
const buyTx = await wallet(buyer).writeContract({
  address: market,
  abi: MARKET_ABI,
  functionName: 'buyPackage',
  args: [1n],
});
await mined(buyTx);

const ownerAfter = await publicClient.readContract({
  address: registry,
  abi: [{ type: 'function', name: 'ownerOf', stateMutability: 'view', inputs: [{ type: 'uint256' }], outputs: [{ type: 'address' }] }],
  functionName: 'ownerOf',
  args: [BigInt(namehash(fullName))],
});
if (ownerAfter.toLowerCase() !== buyer.address.toLowerCase()) {
  throw new Error(`name did not transfer atomically: ${ownerAfter}`);
}
const addressRecord = await publicClient.readContract({
  address: registry,
  abi: [{ type: 'function', name: 'addr', stateMutability: 'view', inputs: [{ type: 'bytes32' }, { type: 'uint256' }], outputs: [{ type: 'bytes' }] }],
  functionName: 'addr',
  args: [namehash(fullName), 60n],
});
if (`0x${addressRecord.slice(-40)}`.toLowerCase() !== buyer.address.toLowerCase()) {
  throw new Error(`resolver address did not follow package: ${addressRecord}`);
}

console.log(
  JSON.stringify(
    {
      label,
      seller: seller.address,
      buyer: buyer.address,
      checkoutTx,
      buyTx,
      circuitIds: settled.circuitIds,
      decision: decision.data.decision,
      ownerAfter,
      addressRecord,
    },
    null,
    2,
  ),
);
