#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPublicClient,
  encodeFunctionData,
  formatEther,
  formatUnits,
  http,
  isAddress,
  parseAbi,
} from 'viem';
import { xLayer } from 'viem/chains';
import { spendCircuit } from '../../packages/circuit/dist/rules.js';
import { netlistBytes } from '../../packages/circuit/dist/tapeout.js';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const statePath = resolve(repo, 'deployments/xlayer-processor.json');
const rpcUrl = process.env.XLAYER_RPC_URL ?? 'https://rpc.xlayer.tech';
const client = createPublicClient({ chain: xLayer, transport: http(rpcUrl) });

const FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761';
const BEM = '0x60e62efa9405d6873c5deabd4e6cc91c25363952';
const FACTORY_FEE = 10_000_000n;
const NAND_PRICE = 10_000n;
const PROTOCOL_FEE = 1_000_000n;
const NAND_SUPPLY = 1_000_000n;
const circuit = spendCircuit();
const NAND_NEEDED = BigInt(circuit.stats.gates);
const NAND_CHARGE = NAND_NEEDED * NAND_PRICE + PROTOCOL_FEE;
const TAPEOUT_FEE = 1_300_000_000_000_000n;
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const A = {
  factory: parseAbi([
    'function createCPU(string name,string symbol,string story,uint256 transistorSupply,uint256 mintPrice) payable returns (address transistors,address circuits)',
    'function deployFee() view returns (uint256)',
  ]),
  bem: parseAbi([
    'function approve(address spender,uint256 amount) returns (bool)',
    'function allowance(address owner,address spender) view returns (uint256)',
    'function balanceOf(address owner) view returns (uint256)',
  ]),
  transistors: parseAbi([
    'function mint(uint256 id,uint256 amount)',
    'function balanceOf(address account,uint256 id) view returns (uint256)',
  ]),
  processor: parseAbi([
    'function name() view returns (string)',
    'function transistors() view returns (address)',
    'function TAPEOUT_FEE() view returns (uint256)',
    'function tapeout(bytes nl,uint32 nIn,uint32 nOut) payable returns (uint256)',
    'function netlist(uint256 id) view returns (bytes)',
    'function eval(uint256 id,bytes inputs) view returns (bytes)',
  ]),
};

async function load() {
  try {
    return JSON.parse(await readFile(statePath, 'utf8'));
  } catch {
    return {
      chainId: 196,
      owner: null,
      processor: null,
      transistors: null,
      circuitId: null,
      transactions: {},
      completed: [],
    };
  }
}

const save = async (state) => writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`);

function nextStep(state) {
  if (!state.completed.includes('approve-factory')) return 'approve-factory';
  if (!state.processor) return 'create-processor';
  if (!state.completed.includes('approve-transistors')) return 'approve-transistors';
  if (!state.completed.includes('mint-nand')) return 'mint-nand';
  if (!state.circuitId) return 'tapeout';
  if (!state.verified) return 'verify';
  return 'done';
}

const labels = {
  'approve-factory': `授权 ${formatUnits(FACTORY_FEE, 8)} BEM 给 TapeOut Factory`,
  'create-processor': '创建 TapeID 处理器',
  'approve-transistors': `授权 ${formatUnits(NAND_CHARGE, 8)} BEM 购买 ${NAND_NEEDED} 个 NAND`,
  'mint-nand': `购买 ${NAND_NEEDED} 个 NAND`,
  tapeout: `流片 ${circuit.stats.gates} 门 Guard 电路`,
  verify: '只读核验网表和 eval',
  done: '完成',
};

async function buildStep(state, wallet) {
  const step = nextStep(state);
  const base = { step, label: labels[step], chainId: 196, wallet };
  if (step === 'approve-factory') {
    return {
      ...base,
      kind: 'call',
      to: BEM,
      data: encodeFunctionData({ abi: A.bem, functionName: 'approve', args: [FACTORY, FACTORY_FEE] }),
      value: '0',
    };
  }
  if (step === 'create-processor') {
    return {
      ...base,
      kind: 'call',
      to: FACTORY,
      data: encodeFunctionData({
        abi: A.factory,
        functionName: 'createCPU',
        args: [
          'TapeID',
          'TAPEID',
          'TapeID: verifiable spending rules for agentic wallets. Each immutable Guard Circuit is taped out on X Layer.',
          NAND_SUPPLY,
          NAND_PRICE,
        ],
      }),
      value: '0',
    };
  }
  if (step === 'approve-transistors') {
    return {
      ...base,
      kind: 'call',
      to: BEM,
      data: encodeFunctionData({
        abi: A.bem,
        functionName: 'approve',
        args: [state.transistors, NAND_CHARGE],
      }),
      value: '0',
    };
  }
  if (step === 'mint-nand') {
    return {
      ...base,
      kind: 'call',
      to: state.transistors,
      data: encodeFunctionData({ abi: A.transistors, functionName: 'mint', args: [0n, NAND_NEEDED] }),
      value: '0',
    };
  }
  if (step === 'tapeout') {
    return {
      ...base,
      kind: 'call',
      to: state.processor,
      data: encodeFunctionData({
        abi: A.processor,
        functionName: 'tapeout',
        args: [netlistBytes(circuit.netlist), circuit.netlist.nIn, circuit.netlist.nOut],
      }),
      value: TAPEOUT_FEE.toString(),
    };
  }
  return { ...base, kind: step === 'done' ? 'done' : 'read' };
}

async function confirm(wallet, hash) {
  const state = await load();
  const step = nextStep(state);
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`transaction reverted: ${hash}`);
  const tx = await client.getTransaction({ hash });
  if (tx.from.toLowerCase() !== wallet.toLowerCase()) throw new Error('signer mismatch');
  if (step === 'create-processor') {
    const log = receipt.logs.find(
      (entry) =>
        entry.address.toLowerCase() === FACTORY.toLowerCase() &&
        entry.topics.length === 4 &&
        entry.topics[0] === '0x2e8868f18a1eaf0222b5b09484fdf12163e9741393f8457cd79d2ae42b2d2290',
    );
    if (!log) throw new Error('factory emitted no processor event');
    state.processor = `0x${log.topics[1].slice(-40)}`;
    state.transistors = `0x${log.topics[2].slice(-40)}`;
  }
  if (step === 'tapeout') {
    const log = receipt.logs.find(
      (entry) =>
        entry.address.toLowerCase() === state.processor.toLowerCase() &&
        entry.topics.length === 4 &&
        entry.topics[0] === TRANSFER &&
        entry.topics[1] === `0x${'0'.repeat(64)}`,
    );
    if (!log) throw new Error('tape-out emitted no circuit transfer');
    state.circuitId = BigInt(log.topics[3]).toString();
  }
  state.owner = wallet;
  state.transactions[step] = hash;
  if (!state.completed.includes(step)) state.completed.push(step);
  await save(state);
  return status(wallet);
}

async function verify(wallet) {
  const state = await load();
  const stored = await client.readContract({
    address: state.processor,
    abi: A.processor,
    functionName: 'netlist',
    args: [BigInt(state.circuitId)],
  });
  const expected = netlistBytes(circuit.netlist);
  if (stored.toLowerCase() !== expected.toLowerCase()) throw new Error('stored netlist differs');
  const answers = {};
  for (const word of [0, 17, 255, 511, 1023]) {
    const input = `0x${word.toString(16).padStart(Math.ceil(circuit.netlist.nIn / 8) * 2, '0')}`;
    const out = await client.readContract({
      address: state.processor,
      abi: A.processor,
      functionName: 'eval',
      args: [BigInt(state.circuitId), input],
    });
    answers[word] = Number(BigInt(out));
  }
  state.verified = { at: new Date().toISOString(), wallet, answers };
  await save(state);
  return status(wallet);
}

async function status(wallet) {
  const state = await load();
  const current = nextStep(state);
  let balances = null;
  if (isAddress(wallet)) {
    const [okb, bem, factoryAllowance, transistorAllowance, nand] = await Promise.all([
      client.getBalance({ address: wallet }),
      client.readContract({ address: BEM, abi: A.bem, functionName: 'balanceOf', args: [wallet] }),
      client.readContract({ address: BEM, abi: A.bem, functionName: 'allowance', args: [wallet, FACTORY] }),
      state.transistors
        ? client.readContract({ address: BEM, abi: A.bem, functionName: 'allowance', args: [wallet, state.transistors] })
        : Promise.resolve(0n),
      state.transistors
        ? client.readContract({ address: state.transistors, abi: A.transistors, functionName: 'balanceOf', args: [wallet, 0n] })
        : Promise.resolve(0n),
    ]);
    balances = {
      okb: formatEther(okb),
      bem: formatUnits(bem, 8),
      factoryAllowance: factoryAllowance.toString(),
      transistorAllowance: transistorAllowance.toString(),
      nand: nand.toString(),
    };
  }
  return {
    state,
    current,
    label: labels[current],
    balances,
    needs: { okb: '0.005', bem: formatUnits(FACTORY_FEE + NAND_CHARGE, 8) },
    circuit: {
      gates: circuit.stats.gates,
      depth: circuit.stats.depth,
      inputs: circuit.netlist.nIn,
      outputs: circuit.netlist.nOut,
      bytes: circuit.bytes.length / 2 - 1,
    },
  };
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
      const html = await readFile(resolve(here, 'processor.html'));
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(html);
    }
    if (req.method === 'GET' && url.pathname === '/api/status') {
      return json(res, 200, await status(url.searchParams.get('wallet')));
    }
    if (req.method === 'POST' && url.pathname === '/api/prepare') {
      const input = await body(req);
      const state = await load();
      return json(res, 200, await buildStep(state, input.wallet));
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

const port = Number(process.env.PROCESSOR_PORT ?? 8811);
server.listen(port, '127.0.0.1', () => console.log(`TapeID processor console: http://127.0.0.1:${port}`));
