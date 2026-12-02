#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPublicClient,
  decodeAbiParameters,
  encodeDeployData,
  encodeFunctionData,
  formatEther,
  http,
  isAddress,
  namehash,
  parseAbi,
} from 'viem';
import { xLayer } from 'viem/chains';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const statePath = resolve(repo, 'deployments/xlayer-registry.json');
const rpcUrl = process.env.XLAYER_RPC_URL ?? 'https://rpc.xlayer.tech';
const client = createPublicClient({ chain: xLayer, transport: http(rpcUrl) });
const ROOT = 'tapeid.eth';

const A = {
  factory: parseAbi([
    'function deployRegistry(string name,string symbol,string baseURI,address admin) returns (address)',
    'event RegistryDeployed(string name,address admin,address registry)',
  ]),
  registry: parseAbi([
    'function addRegistrar(address registrar)',
    'function baseNode() view returns (bytes32)',
    'function owner() view returns (address)',
    'function registrars(address) view returns (bool)',
  ]),
  registrar: parseAbi([
    'function registry() view returns (address)',
    'function baseNode() view returns (bytes32)',
    'function setRelayerRestricted(bool restricted)',
    'function owner() view returns (address)',
  ]),
};

async function artifact(name) {
  return JSON.parse(await readFile(resolve(here, 'artifacts', `${name}.json`), 'utf8'));
}

async function load() {
  try {
    return JSON.parse(await readFile(statePath, 'utf8'));
  } catch {
    return {
      chainId: 196,
      root: ROOT,
      owner: null,
      implementation: null,
      factory: null,
      registry: null,
      registrar: null,
      transactions: {},
      completed: [],
    };
  }
}

const save = async (state) => writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`);

function nextStep(state) {
  if (!state.implementation) return 'deploy-implementation';
  if (!state.factory) return 'deploy-factory';
  if (!state.registry) return 'deploy-registry';
  if (!state.registrar) return 'deploy-registrar';
  if (!state.completed.includes('add-registrar')) return 'add-registrar';
  if (!state.completed.includes('open-registration')) return 'open-registration';
  if (!state.verified) return 'verify';
  return 'done';
}

const labels = {
  'deploy-implementation': '部署名字注册表实现',
  'deploy-factory': '部署名字注册表工厂',
  'deploy-registry': '创建 tapeid.eth 注册表',
  'deploy-registrar': '部署 TapeID Registrar',
  'add-registrar': '授权 Registrar 铸造名字',
  'open-registration': '开放用户自行发送注册交易',
  verify: '只读核验注册表',
  done: '完成',
};

async function step(state, wallet) {
  const current = nextStep(state);
  const base = { step: current, label: labels[current], chainId: 196, wallet };
  if (current === 'deploy-implementation') {
    const a = await artifact('L2Registry');
    return {
      ...base,
      kind: 'deploy',
      to: null,
      data: encodeDeployData({ abi: a.abi, bytecode: a.bytecode, args: [] }),
      value: '0',
    };
  }
  if (current === 'deploy-factory') {
    const a = await artifact('L2RegistryFactory');
    return {
      ...base,
      kind: 'deploy',
      to: null,
      data: encodeDeployData({ abi: a.abi, bytecode: a.bytecode, args: [state.implementation] }),
      value: '0',
    };
  }
  if (current === 'deploy-registry') {
    return {
      ...base,
      kind: 'call',
      to: state.factory,
      data: encodeFunctionData({
        abi: A.factory,
        functionName: 'deployRegistry',
        args: [ROOT, 'TAPEID', '', wallet],
      }),
      value: '0',
    };
  }
  if (current === 'deploy-registrar') {
    const a = await artifact('TapeIDRegistrar');
    return {
      ...base,
      kind: 'deploy',
      to: null,
      data: encodeDeployData({
        abi: a.abi,
        bytecode: a.bytecode,
        args: [state.registry, 'TapeID', '1', wallet, 3n],
      }),
      value: '0',
    };
  }
  if (current === 'add-registrar') {
    return {
      ...base,
      kind: 'call',
      to: state.registry,
      data: encodeFunctionData({
        abi: A.registry,
        functionName: 'addRegistrar',
        args: [state.registrar],
      }),
      value: '0',
    };
  }
  if (current === 'open-registration') {
    return {
      ...base,
      kind: 'call',
      to: state.registrar,
      data: encodeFunctionData({
        abi: A.registrar,
        functionName: 'setRelayerRestricted',
        args: [false],
      }),
      value: '0',
    };
  }
  return { ...base, kind: current === 'done' ? 'done' : 'read' };
}

async function confirm(wallet, hash) {
  const state = await load();
  const current = nextStep(state);
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`transaction reverted: ${hash}`);
  const tx = await client.getTransaction({ hash });
  if (tx.from.toLowerCase() !== wallet.toLowerCase()) throw new Error('signer mismatch');
  if (['deploy-implementation', 'deploy-factory', 'deploy-registrar'].includes(current) && !receipt.contractAddress) {
    throw new Error('deployment emitted no contract address');
  }
  if (current === 'deploy-implementation') state.implementation = receipt.contractAddress;
  if (current === 'deploy-factory') state.factory = receipt.contractAddress;
  if (current === 'deploy-registry') {
    const log = receipt.logs.find((entry) => entry.address.toLowerCase() === state.factory.toLowerCase());
    if (!log) throw new Error('registry event missing');
    const decoded = decodeAbiParameters(
      [{ type: 'string' }, { type: 'address' }, { type: 'address' }],
      log.data,
    );
    state.registry = decoded[2];
  }
  if (current === 'deploy-registrar') state.registrar = receipt.contractAddress;
  state.owner = wallet;
  state.transactions[current] = hash;
  if (!state.completed.includes(current)) state.completed.push(current);
  await save(state);
  return status(wallet);
}

async function verify(wallet) {
  const state = await load();
  const [registryBase, registrarBase, registrarRegistry, registrarAllowed, registryOwner, registrarOwner] =
    await Promise.all([
      client.readContract({ address: state.registry, abi: A.registry, functionName: 'baseNode' }),
      client.readContract({ address: state.registrar, abi: A.registrar, functionName: 'baseNode' }),
      client.readContract({ address: state.registrar, abi: A.registrar, functionName: 'registry' }),
      client.readContract({
        address: state.registry,
        abi: A.registry,
        functionName: 'registrars',
        args: [state.registrar],
      }),
      client.readContract({ address: state.registry, abi: A.registry, functionName: 'owner' }),
      client.readContract({ address: state.registrar, abi: A.registrar, functionName: 'owner' }),
    ]);
  state.verified = {
    at: new Date().toISOString(),
    wallet,
    expectedBaseNode: namehash(ROOT),
    registryBase,
    registrarBase,
    registrarRegistry,
    registrarAllowed,
    registryOwner,
    registrarOwner,
  };
  if (
    registryBase !== namehash(ROOT) ||
    registrarBase !== registryBase ||
    registrarRegistry.toLowerCase() !== state.registry.toLowerCase() ||
    !registrarAllowed
  ) {
    throw new Error('registry verification failed');
  }
  await save(state);
  return status(wallet);
}

async function status(wallet) {
  const state = await load();
  const current = nextStep(state);
  let balance = null;
  if (isAddress(wallet)) balance = formatEther(await client.getBalance({ address: wallet }));
  return { state, current, label: labels[current], balance, needs: { okb: '0.01', bem: '0' } };
}

const json = (res, code, value) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
};
async function body(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(await readFile(resolve(here, 'registry.html')));
    }
    if (req.method === 'GET' && url.pathname === '/api/status') {
      return json(res, 200, await status(url.searchParams.get('wallet')));
    }
    if (req.method === 'POST' && url.pathname === '/api/prepare') {
      const input = await body(req);
      const tx = await step(await load(), input.wallet);
      if (tx.kind === 'call' || tx.kind === 'deploy') {
        const gas = await client.estimateGas({
          account: input.wallet,
          ...(tx.to ? { to: tx.to } : {}),
          data: tx.data,
          value: BigInt(tx.value),
        });
        tx.gas = gas.toString();
        tx.gasPrice = (await client.getGasPrice()).toString();
      }
      return json(res, 200, tx);
    }
    if (req.method === 'POST' && url.pathname === '/api/confirm') {
      const input = await body(req);
      return json(res, 200, await confirm(input.wallet, input.hash));
    }
    if (req.method === 'POST' && url.pathname === '/api/verify') {
      const input = await body(req);
      return json(res, 200, await verify(input.wallet));
    }
    return json(res, 404, { error: 'not found' });
  } catch (error) {
    return json(res, 500, { error: error instanceof Error ? error.message : String(error) });
  }
});

const port = Number(process.env.REGISTRY_PORT ?? 8812);
server.listen(port, '127.0.0.1', () => console.log(`TapeID registry console: http://127.0.0.1:${port}`));
