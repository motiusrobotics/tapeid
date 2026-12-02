#!/usr/bin/env node

import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  encodePacked,
  http,
  isAddress,
  keccak256,
  stringToBytes,
} from 'viem';
import { mnemonicToAccount, privateKeyToAccount } from 'viem/accounts';

const API = (process.env.TAPEID_API_URL || 'https://tapeid.xyz').replace(/\/$/, '');
const RPC = process.env.TAPEID_BSC_TESTNET_RPC || 'https://bsc-testnet-rpc.publicnode.com';
const ROOT_NAME = 'tapeid.eth';
const CHAIN_ID = 97;
const CARD_TEXT_KEY = 'tapeid.card';
const ERC8004_CARD_TYPE = 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1';
const SPEND_TEMPLATE = 'agent-spend';

const CHAIN = {
  id: CHAIN_ID,
  name: 'BSC Testnet',
  nativeCurrency: { name: 'Test BNB', symbol: 'tBNB', decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
};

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
    outputs: [
      { name: 'node', type: 'bytes32' },
      { name: 'circuitIds', type: 'uint256[]' },
    ],
  },
];

const REGISTER_TYPES = {
  Register: [
    { name: 'label', type: 'string' },
    { name: 'owner', type: 'address' },
    { name: 'deadline', type: 'uint256' },
  ],
};

const CARD_FIELDS = [
  'name',
  'address',
  'description',
  'image',
  'services',
  'x402Support',
  'active',
  'registrations',
  'supportedTrust',
  'owner',
  'host',
  'contact',
  'payoutAddress',
  'trackRecordEndpoint',
];

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const command = argv[2];
  const positional = [];
  const flags = {};
  for (let index = 3; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) {
      positional.push(token);
      continue;
    }
    const key = token.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith('--')) {
      flags[key] = true;
      continue;
    }
    flags[key] = next;
    index += 1;
  }
  return { command, positional, flags };
}

function flag(flags, name, fallback) {
  return flags[name] === undefined ? fallback : flags[name];
}

function boolFlag(flags, name) {
  return flags[name] === true || flags[name] === 'true' || flags[name] === '1';
}

function required(flags, name) {
  const value = flags[name];
  if (value === undefined || value === true || value === '') fail(`--${name} is required`);
  return String(value);
}

function labelOnly(value) {
  return String(value || '').toLowerCase().replace(new RegExp(`\\.${ROOT_NAME.replaceAll('.', '\\.')}$`), '');
}

function fullName(value) {
  return `${labelOnly(value)}.${ROOT_NAME}`;
}

async function request(path, init = {}) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.headers || {}) },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const reason = body?.errors?.[0]?.message || `HTTP ${response.status}`;
    throw new Error(`${path}: ${reason}`);
  }
  return body;
}

function readWallet(path) {
  const absolute = resolve(path);
  let mode;
  try {
    mode = statSync(absolute).mode & 0o777;
  } catch {
    fail(`cannot read key file: ${absolute}`);
  }
  if ((mode & 0o077) !== 0) {
    console.error('warning: key file is readable by group/others; restrict it to mode 600');
  }
  const text = readFileSync(absolute, 'utf8');
  let privateKey;
  let mnemonic;
  try {
    const parsed = JSON.parse(text);
    privateKey = parsed.privateKey || parsed.private_key || parsed.key;
    mnemonic = parsed.mnemonic || parsed.seedPhrase || parsed.seed;
  } catch {
    // Plain text wallets are handled below.
  }
  privateKey ||= text.match(/0x[0-9a-fA-F]{64}/)?.[0];
  if (privateKey) return privateKeyToAccount(privateKey);
  if (mnemonic) return mnemonicToAccount(String(mnemonic).trim());
  fail('key file contains no private key or mnemonic');
}

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
}

function defaultVisibility() {
  const visibility = Object.fromEntries(CARD_FIELDS.map((field) => [field, 'private']));
  visibility.name = 'public';
  visibility.address = 'public';
  return visibility;
}

function publicCardEnvelope(card) {
  const visibility = { ...defaultVisibility(), ...(card.tapeid?.visibility || {}) };
  const visible = {};
  if (visibility.name === 'public') visible.name = card.name;
  if (visibility.description === 'public') visible.description = card.description;
  if (visibility.image === 'public') visible.image = card.image;
  if (visibility.services === 'public') visible.services = card.services;
  if (visibility.x402Support === 'public') visible.x402Support = card.x402Support;
  if (visibility.active === 'public') visible.active = card.active;
  if (visibility.registrations === 'public') visible.registrations = card.registrations;
  if (visibility.supportedTrust === 'public' && card.supportedTrust) visible.supportedTrust = card.supportedTrust;
  if (card.tapeid?.rules) visible.rules = card.tapeid.rules;
  if (card.tapeid?.cardVersion !== undefined) visible.cardVersion = card.tapeid.cardVersion;
  if (card.tapeid?.circuits) visible.circuits = card.tapeid.circuits;
  const contentHash = keccak256(stringToBytes(canonicalJson(card)));
  const envelope = {
    type: card.type,
    ...visible,
    tapeid: {
      contentHash,
      visibility,
      ...(card.tapeid?.cardVersion !== undefined ? { cardVersion: card.tapeid.cardVersion } : {}),
      ...(visible.rules ? { rules: visible.rules } : {}),
      ...(visible.circuits ? { circuits: visible.circuits } : {}),
      note: 'fields marked private are never written on chain; contentHash covers the whole card',
    },
  };
  return `data:application/json;base64,${Buffer.from(canonicalJson(envelope)).toString('base64')}`;
}

function namehash(name) {
  let node = `0x${'00'.repeat(32)}`;
  for (const label of name.split('.').reverse()) {
    node = keccak256(
      new Uint8Array([
        ...Buffer.from(node.slice(2), 'hex'),
        ...Buffer.from(keccak256(stringToBytes(label)).slice(2), 'hex'),
      ]),
    );
  }
  return node;
}

function avatar(label) {
  const text = label.slice(0, 10).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" rx="36" fill="#171915"/><text x="24" y="132" font-family="monospace" font-size="34" fill="#f6f1df">${text}</text><text x="26" y="174" font-family="monospace" font-size="18" fill="#c9b86f">TAPEID AGENT</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

function payeesFrom(flags) {
  const raw = flag(flags, 'payees', '');
  if (!raw || raw === true) return [];
  const entries = String(raw).split(',').map((entry) => entry.trim().toLowerCase()).filter(Boolean);
  for (const entry of entries) {
    if (!isAddress(entry)) fail(`invalid payee address: ${entry}`);
  }
  return entries;
}

function spendingRule({ processor, circuitId, flags }) {
  const unitUsd = Number(flag(flags, 'unit', 10));
  const dailyBudgetUsd = Number(flag(flags, 'budget', 100));
  if (![1, 10, 100].includes(unitUsd)) fail('--unit must be 1, 10, or 100');
  if (!Number.isInteger(dailyBudgetUsd) || dailyBudgetUsd < unitUsd) {
    fail('--budget must be an integer no smaller than --unit');
  }
  return {
    template: SPEND_TEMPLATE,
    chainId: CHAIN_ID,
    processor,
    circuitId: String(circuitId),
    unitUsd,
    dailyBudgetUsd,
    payees: payeesFrom(flags),
  };
}

function circuitReference(rule) {
  return {
    role: 'payment',
    template: SPEND_TEMPLATE,
    chainId: CHAIN_ID,
    processor: rule.processor,
    circuitId: rule.circuitId,
    active: true,
  };
}

function buildCard({ label, rule, flags }) {
  const name = fullName(label);
  return {
    type: ERC8004_CARD_TYPE,
    name,
    description: String(flag(flags, 'description', `${name} — an AI agent with a verifiable spending rule on BSC Testnet.`)),
    image: avatar(labelOnly(label)),
    services: [],
    x402Support: false,
    active: true,
    registrations: [],
    supportedTrust: [],
    tapeid: {
      ensName: name,
      host: 'TapeID',
      updatedAt: new Date().toISOString(),
      cardVersion: 1,
      circuits: [circuitReference(rule)],
      rules: rule,
    },
  };
}

async function publishCard({ label, account, processor, circuitId, flags }) {
  const config = (await request('/v1/config')).data;
  if (config.chain.chainId !== CHAIN_ID) fail(`expected BSC Testnet ${CHAIN_ID}, API reports ${config.chain.chainId}`);
  if (!config.l2Registry) fail('API does not expose an L2 registry');
  const rule = spendingRule({ processor, circuitId, flags });
  const card = buildCard({ label, rule, flags });
  const value = publicCardEnvelope(card);
  const expiration = Math.floor(Date.now() / 1000) + 900;
  const payload = keccak256(
    encodePacked(
      ['address', 'bytes32', 'string', 'string', 'uint256'],
      [config.l2Registry, namehash(card.name), CARD_TEXT_KEY, value, BigInt(expiration)],
    ),
  );
  const signature = await account.signMessage({ message: { raw: payload } });
  return (
    await request(`/v1/names/${encodeURIComponent(labelOnly(label))}/card`, {
      method: 'PUT',
      body: JSON.stringify({ card, expiration, signer: account.address, signature }),
    })
  ).data;
}

async function mint(label, flags) {
  const account = readWallet(required(flags, 'key-file'));
  const template = flag(flags, 'template', SPEND_TEMPLATE);
  if (template !== SPEND_TEMPLATE) fail(`only ${SPEND_TEMPLATE} is live`);
  const quote = (
    await request('/v1/packages/quote', {
      method: 'POST',
      body: JSON.stringify({ label, owner: account.address, templates: [template] }),
    })
  ).data;
  const prepared = (
    await request(`/v1/packages/quotes/${quote.id}/checkout`, {
      method: 'POST',
      body: JSON.stringify({
        owner: account.address,
        registerDeadline: Math.floor(Date.now() / 1000) + 15 * 60,
      }),
    })
  ).data;
  if (prepared.chainId !== CHAIN_ID) fail(`checkout is not BSC Testnet ${CHAIN_ID}`);
  if (prepared.paymentMode !== 'native') fail('checkout is not native tBNB payment');

  const summary = {
    network: 'BSC Testnet',
    chainId: CHAIN_ID,
    label: quote.label,
    fullName: quote.fullName,
    owner: account.address,
    template,
    platformPaymentTbnb: Number(BigInt(prepared.paymentAmount)) / 1e18,
    totalValueTbnbBeforeGas: Number(BigInt(prepared.value)) / 1e18,
    processor: prepared.processor,
    execute: boolFlag(flags, 'execute'),
    publish: boolFlag(flags, 'publish'),
  };
  if (!boolFlag(flags, 'execute')) {
    console.log(JSON.stringify({ ...summary, status: 'dry-run', quoteId: quote.id }, null, 2));
    return;
  }

  const registerSignature = await account.signTypedData({
    domain: prepared.registerTypedData.domain,
    types: REGISTER_TYPES,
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
  const publicClient = createPublicClient({ chain: CHAIN, transport: http(RPC) });
  const wallet = createWalletClient({ account, chain: CHAIN, transport: http(RPC) });
  const txHash = await wallet.sendTransaction({ to: prepared.to, data, value: BigInt(prepared.value) });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== 'success') fail(`transaction reverted: ${txHash}`);
  const settled = (
    await request(`/v1/packages/quotes/${quote.id}/settle`, {
      method: 'POST',
      body: JSON.stringify({ owner: account.address, txHash }),
    })
  ).data;

  const card = boolFlag(flags, 'publish')
    ? await publishCard({
        label: quote.label,
        account,
        processor: prepared.processor,
        circuitId: settled.circuitIds[0],
        flags,
      })
    : null;
  console.log(JSON.stringify({ ...summary, status: 'minted', txHash, circuitIds: settled.circuitIds, card }, null, 2));
}

async function testPayment(label) {
  const found = (await request(`/v1/names/${encodeURIComponent(labelOnly(label))}`)).data;
  const rules = found.card?.rules;
  if (!rules) fail('publish an identity card with an AI spending rule first');
  const payee = '0x000000000000000000000000000000000000dead';
  const safeAmount = Math.max(rules.unitUsd, Math.min(20, rules.dailyBudgetUsd));
  const cases = [
    ['unknown payee without approval', { amountUsd: safeAmount, spentTodayUsd: 0, payee, humanApproved: false }, 'ask'],
    ['same request with human approval', { amountUsd: safeAmount, spentTodayUsd: 0, payee, humanApproved: true }, 'allow'],
    ['over daily budget with approval', { amountUsd: rules.dailyBudgetUsd + rules.unitUsd, spentTodayUsd: 0, payee, humanApproved: true }, 'deny'],
  ];
  const results = [];
  for (const [name, payment, expected] of cases) {
    const result = (
      await request(`/v1/packages/${encodeURIComponent(labelOnly(label))}/evaluate`, {
        method: 'POST',
        body: JSON.stringify({ role: 'payment', payment }),
      })
    ).data;
    results.push({ name, expected, actual: result.decision, pass: result.decision === expected, receiptHash: result.receiptHash });
  }
  console.log(JSON.stringify({ network: 'BSC Testnet', chainId: CHAIN_ID, name: fullName(label), results }, null, 2));
  if (results.some((result) => !result.pass)) process.exitCode = 1;
}

async function main() {
  const { command, positional, flags } = parseArgs(process.argv);
  if (!command || command === 'help' || command === '--help') {
    console.log(`tapeid-agent — BSC Testnet chain ${CHAIN_ID}

commands:
  config
  wallet --key-file PATH
  balance --address 0x... | --key-file PATH
  available LABEL [--owner 0x...]
  inspect LABEL
  guard LABEL
  evaluate LABEL --amount 20 --spent 0 --payee 0x... [--approved true]
  test LABEL
  quote LABEL --key-file PATH
  mint LABEL --key-file PATH [--budget 100 --unit 10 --payees 0x...,0x...] [--execute --publish]
  publish LABEL --key-file PATH --processor 0x... --circuit-id N [--budget 100 --unit 10 --payees 0x...]

Default mint behavior is a dry run. Only --execute spends funds.`);
    return;
  }

  if (command === 'config') {
    const config = (await request('/v1/config')).data;
    console.log(JSON.stringify({ network: config.chain.name, chainId: config.chain.chainId, rootName: config.rootName, nativePrice: config.payment?.nativePrice }, null, 2));
    return;
  }

  if (command === 'wallet') {
    const account = readWallet(required(flags, 'key-file'));
    console.log(JSON.stringify({ address: account.address, network: 'BSC Testnet', chainId: CHAIN_ID }, null, 2));
    return;
  }

  if (command === 'balance') {
    const address = flags.address && flags.address !== true ? String(flags.address) : readWallet(required(flags, 'key-file')).address;
    if (!isAddress(address)) fail('invalid address');
    const client = createPublicClient({ chain: CHAIN, transport: http(RPC) });
    const wei = await client.getBalance({ address });
    console.log(JSON.stringify({ address, network: 'BSC Testnet', chainId: CHAIN_ID, balanceTbnb: Number(wei) / 1e18 }, null, 2));
    return;
  }

  if (command === 'available') {
    if (!positional[0]) fail('LABEL is required');
    const owner = flags.owner && flags.owner !== true ? `?owner=${encodeURIComponent(String(flags.owner))}` : '';
    console.log(JSON.stringify((await request(`/v1/names/${encodeURIComponent(labelOnly(positional[0]))}/available${owner}`)).data, null, 2));
    return;
  }

  if (command === 'inspect') {
    if (!positional[0]) fail('LABEL is required');
    console.log(JSON.stringify((await request(`/v1/names/${encodeURIComponent(labelOnly(positional[0]))}`)).data, null, 2));
    return;
  }

  if (command === 'guard') {
    if (!positional[0]) fail('LABEL is required');
    console.log(`${API}/guard/${encodeURIComponent(labelOnly(positional[0]))}/prompt.txt`);
    return;
  }

  if (command === 'evaluate') {
    if (!positional[0]) fail('LABEL is required');
    const payment = {
      amountUsd: Number(required(flags, 'amount')),
      spentTodayUsd: Number(flag(flags, 'spent', 0)),
      payee: required(flags, 'payee'),
      humanApproved: boolFlag(flags, 'approved'),
    };
    if (!isAddress(payment.payee)) fail('--payee must be a valid address');
    console.log(
      JSON.stringify(
        (
          await request(`/v1/packages/${encodeURIComponent(labelOnly(positional[0]))}/evaluate`, {
            method: 'POST',
            body: JSON.stringify({ role: 'payment', payment }),
          })
        ).data,
        null,
        2,
      ),
    );
    return;
  }

  if (command === 'test') {
    if (!positional[0]) fail('LABEL is required');
    await testPayment(positional[0]);
    return;
  }

  if (command === 'quote') {
    if (!positional[0]) fail('LABEL is required');
    const account = readWallet(required(flags, 'key-file'));
    console.log(
      JSON.stringify(
        (
          await request('/v1/packages/quote', {
            method: 'POST',
            body: JSON.stringify({ label: labelOnly(positional[0]), owner: account.address, templates: [SPEND_TEMPLATE] }),
          })
        ).data,
        null,
        2,
      ),
    );
    return;
  }

  if (command === 'mint' || command === 'buy') {
    if (!positional[0]) fail('LABEL is required');
    await mint(labelOnly(positional[0]), flags);
    return;
  }

  if (command === 'publish') {
    if (!positional[0]) fail('LABEL is required');
    const account = readWallet(required(flags, 'key-file'));
    const processor = required(flags, 'processor');
    const circuitId = required(flags, 'circuit-id');
    if (!isAddress(processor)) fail('--processor must be an address');
    const data = await publishCard({ label: positional[0], account, processor, circuitId, flags });
    console.log(JSON.stringify({ network: 'BSC Testnet', chainId: CHAIN_ID, name: fullName(positional[0]), ...data }, null, 2));
    return;
  }

  fail(`unknown command: ${command}`);
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
