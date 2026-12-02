#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPublicClient,
  decodeEventLog,
  encodeDeployData,
  encodeFunctionData,
  formatEther,
  formatUnits,
  http,
  isAddress,
  keccak256,
  namehash,
  parseAbi,
  stringToHex,
} from 'viem';
import { xLayer } from 'viem/chains';
import { spendCircuit } from '../../packages/circuit/dist/rules.js';
import { netlistBytes } from '../../packages/circuit/dist/tapeout.js';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const statePath = resolve(repo, 'deployments/xlayer-production.json');
const rpcUrl = process.env.XLAYER_RPC_URL ?? 'https://rpc.xlayer.tech';
const publicClient = createPublicClient({ chain: xLayer, transport: http(rpcUrl) });

const FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761';
const BEM = '0x60e62efa9405d6873c5deabd4e6cc91c25363952';
const ISSUER = '0xe3b84575cae0902F4df906DDA3F32bBE6F92439d';
const EXPLORER = 'https://www.oklink.com/xlayer';
const ROOT_NAME = 'tapeid.eth';
const DEMO_LABEL = 'demo';
const MIN_LABEL_BYTES = 3n;
const TAPEOUT_FEE = 1_300_000_000_000_000n;
const NAND_PRICE = 10_000n;
const PROTOCOL_FEE = 1_000_000n;
const NAND_NEEDED = BigInt(spendCircuit().stats.gates);
const NAND_SUPPLY = 1_000_000n;
const NAND_RESERVE = 5_000n;
const NAND_CHARGE = NAND_NEEDED * NAND_PRICE + PROTOCOL_FEE;
const RESERVE_CHARGE = NAND_RESERVE * NAND_PRICE + PROTOCOL_FEE;
const FACTORY_FEE = 10_000_000n;

const artifact = async (name) =>
  JSON.parse(await readFile(resolve(here, 'artifacts', `${name}.json`), 'utf8'));

const A = {
  factory: parseAbi([
    'function createCPU(string name,string symbol,string story,uint256 transistorSupply,uint256 mintPrice) payable returns (address transistors,address circuits)',
    'function deployFee() view returns (uint256)',
    'function deployRegistry(string name, string symbol, string baseURI, address admin) returns (address)',
    'event RegistryDeployed(string name, address admin, address registry)',
  ]),
  registry: parseAbi([
    'function addRegistrar(address registrar)',
    'function registrars(address) view returns (bool)',
    'function baseNode() view returns (bytes32)',
    'function owner() view returns (address)',
  ]),
  registrar: parseAbi([
    'function register(string label,address beneficiary,uint256 deadline,bytes signature) returns (bytes32)',
    'function setRelayer(address relayer,bool allowed)',
    'function setRelayerRestricted(bool restricted)',
    'function registry() view returns (address)',
    'function baseNode() view returns (bytes32)',
  ]),
  record: parseAbi([
    'function setVerifier(address verifier,bool allowed)',
    'function admin() view returns (address)',
  ]),
  processor: parseAbi([
    'function tapeout(bytes nl,uint32 nIn,uint32 nOut) payable returns (uint256)',
    'function netlist(uint256 id) view returns (bytes)',
    'function eval(uint256 id,bytes inputs) view returns (bytes)',
    'event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)',
  ]),
  transistors: parseAbi([
    'function mint(uint256 id,uint256 amount)',
    'function balanceOf(address account,uint256 id) view returns (uint256)',
  ]),
  bem: parseAbi([
    'function approve(address spender,uint256 amount) returns (bool)',
    'function allowance(address owner,address spender) view returns (uint256)',
    'function balanceOf(address owner) view returns (uint256)',
  ]),
};

async function loadState() {
  try {
    return JSON.parse(await readFile(statePath, 'utf8'));
  } catch {
    return {
      $comment:
        'X Layer mainnet deployment record. Transactions are signed in the operator browser; this file only records confirmed receipts.',
      chain: { name: 'xlayer', chainId: 196, rpcUrl, explorer: EXPLORER },
      rootName: ROOT_NAME,
      owner: null,
      registryImplementation: null,
      registryFactory: null,
      registry: null,
      registrar: null,
      recordRegistry: null,
      checkout: null,
      market: null,
      processor: null,
      transistors: null,
      circuitId: null,
      demoName: null,
      transactions: {},
      completed: [],
    };
  }
}

async function saveState(state) {
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`);
}

function nextStep(state) {
  if (!state.registryImplementation) return 'deploy-registry-implementation';
  if (!state.registryFactory) return 'deploy-registry-factory';
  if (!state.registry) return 'deploy-registry';
  if (!state.registrar) return 'deploy-registrar';
  if (!state.completed.includes('add-registrar')) return 'add-registrar';
  if (!state.completed.includes('allow-issuer-relayer')) return 'allow-issuer-relayer';
  if (!state.completed.includes('open-registration')) return 'open-registration';
  if (!state.recordRegistry) return 'deploy-record-registry';
  if (!state.completed.includes('set-record-verifier')) return 'set-record-verifier';
  if (!state.completed.includes('approve-factory-bem')) return 'approve-factory-bem';
  if (!state.processor) return 'create-processor';
  if (!state.checkout) return 'deploy-checkout';
  if (!state.completed.includes('allow-checkout')) return 'allow-checkout';
  if (!state.market) return 'deploy-market';
  if (!state.completed.includes('fund-issuer-gas')) return 'fund-issuer-gas';
  if (!state.completed.includes('approve-reserve-bem')) return 'approve-reserve-bem';
  if (!state.completed.includes('fund-reserve')) return 'fund-reserve';
  if (!state.completed.includes('approve-canonical-bem')) return 'approve-canonical-bem';
  if (!state.completed.includes('mint-canonical-nand')) return 'mint-canonical-nand';
  if (!state.circuitId) return 'tapeout';
  if (!state.demoName) return 'register-demo';
  if (!state.verified) return 'verify';
  return 'done';
}

function stepLabel(step) {
  return {
    'deploy-registry-implementation': '部署 Durin L2Registry 实现',
    'deploy-registry-factory': '部署受限的 L2RegistryFactory',
    'deploy-registry': '创建 tapeid.eth 名字注册表',
    'deploy-registrar': '部署 TapeIDRegistrar',
    'add-registrar': '授权 Registrar 铸造名字',
    'allow-issuer-relayer': '授权 API issuer 代付注册 gas',
    'open-registration': '开放“用户签名后任何人可提交”的注册路径',
    'deploy-record-registry': '部署不可篡改履历记录',
    'set-record-verifier': '授权 TapeID 验证器写入履历',
    'deploy-checkout': '部署原子名字 + 电路 Checkout',
    'allow-checkout': '授权 Checkout 调用 Registrar',
    'deploy-market': '部署身份包交易市场',
    'fund-issuer-gas': '给服务端 issuer 充值少量 OKB（卡发布/记录验证 gas）',
    'approve-factory-bem': `授权 ${formatUnits(FACTORY_FEE, 8)} BEM 创建 TapeID 处理器`,
    'create-processor': '创建 TapeID 处理器（1,000,000 NAND）',
    'approve-reserve-bem': `授权 ${formatUnits(RESERVE_CHARGE, 8)} BEM 给付费 Checkout 储备`,
    'fund-reserve': `注入 ${formatUnits(RESERVE_CHARGE, 8)} BEM 运营储备`,
    'approve-canonical-bem': `授权 ${formatUnits(NAND_CHARGE, 8)} BEM 流片公共 Guard`,
    'mint-canonical-nand': `铸造公共 Guard 所需的 ${NAND_NEEDED} 个 NAND`,
    tapeout: `将 ${spendCircuit().stats.gates} 门守卫电路流片到 X Layer`,
    'register-demo': `注册公开演示名 ${DEMO_LABEL}.${ROOT_NAME}`,
    verify: '重新读取链上字节并抽样 eval',
    done: '全部完成',
  }[step] ?? step;
}

async function buildStep(state, wallet, signature) {
  const step = nextStep(state);
  const common = { chainId: 196, step, label: stepLabel(step), wallet };
  switch (step) {
    case 'deploy-registry-implementation': {
      const a = await artifact('L2Registry');
      return {
        ...common,
        kind: 'deploy',
        to: null,
        data: encodeDeployData({ abi: a.abi, bytecode: a.bytecode, args: [] }),
        value: '0',
        explanation: 'OpenZeppelin/Durin registry implementation. No funds are sent to it.',
      };
    }
    case 'deploy-registry-factory': {
      const a = await artifact('L2RegistryFactory');
      return {
        ...common,
        kind: 'deploy',
        to: null,
        data: encodeDeployData({
          abi: a.abi,
          bytecode: a.bytecode,
          args: [state.registryImplementation],
        }),
        value: '0',
        explanation: `Factory with immutable implementation ${state.registryImplementation}.`,
      };
    }
    case 'deploy-registry':
      return {
        ...common,
        kind: 'call',
        to: state.registryFactory,
        data: encodeFunctionData({
          abi: A.factory,
          functionName: 'deployRegistry',
          args: [ROOT_NAME, 'TAPEID', '', wallet],
        }),
        value: '0',
        explanation: `Creates an ERC-721 name registry owned by ${wallet}.`,
      };
    case 'deploy-registrar': {
      const a = await artifact('TapeIDRegistrar');
      return {
        ...common,
        kind: 'deploy',
        data: encodeDeployData({
          abi: a.abi,
          bytecode: a.bytecode,
          args: [state.registry, 'TapeID', '1', wallet, MIN_LABEL_BYTES],
        }),
        to: null,
        value: '0',
        explanation: 'Issues signed TapeID names into the Durin registry.',
      };
    }
    case 'add-registrar':
      return {
        ...common,
        kind: 'call',
        to: state.registry,
        data: encodeFunctionData({
          abi: A.registry,
          functionName: 'addRegistrar',
          args: [state.registrar],
        }),
        value: '0',
      };
    case 'allow-issuer-relayer':
      return {
        ...common,
        kind: 'call',
        to: state.registrar,
        data: encodeFunctionData({
          abi: A.registrar,
          functionName: 'setRelayer',
          args: [ISSUER, true],
        }),
        value: '0',
      };
    case 'open-registration':
      return {
        ...common,
        kind: 'call',
        to: state.registrar,
        data: encodeFunctionData({
          abi: A.registrar,
          functionName: 'setRelayerRestricted',
          args: [false],
        }),
        value: '0',
        explanation: 'Anyone may submit, but a name is still minted only with the owner’s EIP-712 signature.',
      };
    case 'deploy-record-registry': {
      const a = await artifact('TapeIDRecordRegistry');
      return {
        ...common,
        kind: 'deploy',
        data: encodeDeployData({ abi: a.abi, bytecode: a.bytecode, args: [state.registry, wallet] }),
        to: null,
        value: '0',
      };
    }
    case 'set-record-verifier':
      return {
        ...common,
        kind: 'call',
        to: state.recordRegistry,
        data: encodeFunctionData({
          abi: A.record,
          functionName: 'setVerifier',
          args: [ISSUER, true],
        }),
        value: '0',
      };
    case 'approve-factory-bem':
      return {
        ...common,
        kind: 'call',
        to: BEM,
        data: encodeFunctionData({
          abi: A.bem,
          functionName: 'approve',
          args: [FACTORY, FACTORY_FEE],
        }),
        value: '0',
        explanation: `Approves exactly ${formatUnits(FACTORY_FEE, 8)} BEM for one TapeID processor.`,
      };
    case 'create-processor':
      return {
        ...common,
        kind: 'call',
        to: FACTORY,
        data: encodeFunctionData({
          abi: A.factory,
          functionName: 'createCPU',
          args: [
            'TapeID',
            'TAPEID',
            'TapeID: verifiable spending rules for agentic wallets. NAND is consumed when immutable Guard Circuits are taped out on X Layer.',
            NAND_SUPPLY,
            NAND_PRICE,
          ],
        }),
        value: '0',
        explanation: `Creates a 1,000,000 NAND supply at ${formatUnits(NAND_PRICE, 8)} BEM per NAND.`,
      };
    case 'deploy-checkout': {
      const a = await artifact('TapeIDPackageCheckout');
      return {
        ...common,
        kind: 'deploy',
        data: encodeDeployData({
          abi: a.abi,
          bytecode: a.bytecode,
          args: [state.registrar, state.processor, ISSUER, BEM, wallet],
        }),
        to: null,
        value: '0',
      };
    }
    case 'allow-checkout':
      return {
        ...common,
        kind: 'call',
        to: state.registrar,
        data: encodeFunctionData({
          abi: A.registrar,
          functionName: 'setRelayer',
          args: [state.checkout, true],
        }),
        value: '0',
      };
    case 'deploy-market': {
      const a = await artifact('TapeIDPackageMarket');
      return {
        ...common,
        kind: 'deploy',
        data: encodeDeployData({ abi: a.abi, bytecode: a.bytecode, args: [wallet, 500n] }),
        to: null,
        value: '0',
      };
    }
    case 'fund-issuer-gas':
      return {
        ...common,
        kind: 'call',
        to: ISSUER,
        data: '0x',
        value: '20000000000000000',
        explanation: 'Sends 0.02 OKB to the dedicated service signer. It cannot move the owner wallet or any Name NFT.',
      };
    case 'approve-reserve-bem':
      return {
        ...common,
        kind: 'call',
        to: BEM,
        data: encodeFunctionData({
          abi: A.bem,
          functionName: 'approve',
          args: [state.checkout, RESERVE_CHARGE],
        }),
        value: '0',
        explanation: `Approves exactly ${formatUnits(RESERVE_CHARGE, 8)} BEM for the checkout reserve.`,
      };
    case 'fund-reserve':
      return {
        ...common,
        kind: 'call',
        to: state.checkout,
        data: encodeFunctionData({
          abi: parseAbi(['function fundReserve(uint256 amount)']),
          functionName: 'fundReserve',
          args: [RESERVE_CHARGE],
        }),
        value: '0',
      };
    case 'approve-canonical-bem':
      return {
        ...common,
        kind: 'call',
        to: BEM,
        data: encodeFunctionData({
          abi: A.bem,
          functionName: 'approve',
          args: [state.transistors, NAND_CHARGE],
        }),
        value: '0',
        explanation: `Approves exactly ${formatUnits(NAND_CHARGE, 8)} BEM for the public Guard NAND.`,
      };
    case 'mint-canonical-nand':
      return {
        ...common,
        kind: 'call',
        to: state.transistors,
        data: encodeFunctionData({
          abi: A.transistors,
          functionName: 'mint',
          args: [0n, NAND_NEEDED],
        }),
        value: '0',
      };
    case 'tapeout': {
      const circuit = spendCircuit();
      return {
        ...common,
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
    case 'register-demo': {
      if (!signature) {
        const deadline = BigInt(Math.floor(Date.now() / 1000) + 30 * 60);
        return {
          ...common,
          requiresSignature: true,
          typedData: {
            domain: {
              name: 'TapeID',
              version: '1',
              chainId: 196,
              verifyingContract: state.registrar,
            },
            types: {
              Register: [
                { name: 'label', type: 'string' },
                { name: 'owner', type: 'address' },
                { name: 'deadline', type: 'uint256' },
              ],
            },
            primaryType: 'Register',
            message: { label: DEMO_LABEL, owner: wallet, deadline: deadline.toString() },
          },
        };
      }
      const typed = JSON.parse(signature.typedData);
      return {
        ...common,
        kind: 'call',
        to: state.registrar,
        data: encodeFunctionData({
          abi: A.registrar,
          functionName: 'register',
          args: [DEMO_LABEL, wallet, BigInt(typed.message.deadline), signature.signature],
        }),
        value: '0',
      };
    }
    default:
      return { ...common, kind: 'done' };
  }
}

async function confirmStep(wallet, hash) {
  if (!isAddress(wallet)) throw new Error('invalid wallet');
  const state = await loadState();
  const step = nextStep(state);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`transaction reverted: ${hash}`);
  const tx = await publicClient.getTransaction({ hash });
  if (tx.from.toLowerCase() !== wallet.toLowerCase()) throw new Error('receipt signer does not match');

  if ([
    'deploy-registry-implementation',
    'deploy-registry-factory',
    'deploy-registrar',
    'deploy-record-registry',
    'deploy-checkout',
    'deploy-market',
  ].includes(step)) {
    if (!receipt.contractAddress) throw new Error('deployment emitted no contract address');
  }
  if (step === 'deploy-registry-implementation') state.registryImplementation = receipt.contractAddress;
  if (step === 'deploy-registry-factory') state.registryFactory = receipt.contractAddress;
  if (step === 'deploy-registry') {
    const log = receipt.logs.find((entry) => entry.address.toLowerCase() === state.registryFactory.toLowerCase());
    if (!log) throw new Error('registry factory emitted no event');
    const decoded = decodeEventLog({ abi: A.factory, data: log.data, topics: log.topics });
    state.registry = decoded.args[2];
  }
  if (step === 'deploy-registrar') state.registrar = receipt.contractAddress;
  if (step === 'deploy-record-registry') state.recordRegistry = receipt.contractAddress;
  if (step === 'create-processor') {
    const created = receipt.logs.find(
      (entry) =>
        entry.address.toLowerCase() === FACTORY.toLowerCase() &&
        entry.topics.length === 4 &&
        entry.topics[0] === '0x2e8868f18a1eaf0222b5b09484fdf12163e9741393f8457cd79d2ae42b2d2290',
    );
    if (!created) throw new Error('factory emitted no CPUCreated event');
    state.processor = `0x${created.topics[1].slice(-40)}`;
    state.transistors = `0x${created.topics[2].slice(-40)}`;
  }
  if (step === 'deploy-checkout') state.checkout = receipt.contractAddress;
  if (step === 'deploy-market') state.market = receipt.contractAddress;
  if (step === 'tapeout') {
    const transfer = receipt.logs.find((entry) => {
      if (entry.address.toLowerCase() !== state.processor.toLowerCase() || entry.topics.length !== 4) return false;
      return entry.topics[0] === '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
        && entry.topics[1] === `0x${'0'.repeat(64)}`;
    });
    if (!transfer) throw new Error('tape-out emitted no circuit NFT Transfer');
    state.circuitId = BigInt(transfer.topics[3]).toString();
  }
  if (step === 'register-demo') {
    state.demoName = `${DEMO_LABEL}.${ROOT_NAME}`;
  }
  state.owner = wallet;
  state.transactions[step] = hash;
  if (!state.completed.includes(step)) state.completed.push(step);
  await saveState(state);
  return await status(wallet);
}

async function verifyDeployment(wallet) {
  const state = await loadState();
  if (!state.circuitId) throw new Error('circuit has not been taped out');
  const circuit = spendCircuit();
  const stored = await publicClient.readContract({
    address: state.processor,
    abi: A.processor,
    functionName: 'netlist',
    args: [BigInt(state.circuitId)],
  });
  const expected = netlistBytes(circuit.netlist);
  if (stored.toLowerCase() !== expected.toLowerCase()) {
    throw new Error('stored netlist bytes do not match the compiled circuit');
  }
  const words = [0, 1, 17, 63, 127, 255, 511, 777, 1023];
  const outputWords = [];
  for (const word of words) {
    const bytes = `0x${word.toString(16).padStart(Math.ceil(circuit.netlist.nIn / 8) * 2, '0')}`;
    const out = await publicClient.readContract({
      address: state.processor,
      abi: A.processor,
      functionName: 'eval',
      args: [BigInt(state.circuitId), bytes],
    });
    outputWords.push(Number(BigInt(out)));
  }
  const registryBase = await publicClient.readContract({
    address: state.registry,
    abi: A.registry,
    functionName: 'baseNode',
  });
  if (registryBase !== namehash(ROOT_NAME)) throw new Error('registry baseNode mismatch');
  state.verified = {
    at: new Date().toISOString(),
    wallet,
    storedBytes: stored,
    storedBytesSha256Source: keccak256(stored),
    expectedBytesSha256Source: keccak256(expected),
    sampledInputs: words,
    sampledOutputs: outputWords,
    registryBaseNode: registryBase,
  };
  await saveState(state);
  return await status(wallet);
}

async function status(wallet) {
  const state = await loadState();
  const address = isAddress(wallet) ? wallet : null;
  let balances = null;
  if (address) {
    const [okb, bem] = await Promise.all([
      publicClient.getBalance({ address }),
      publicClient.readContract({ address: BEM, abi: A.bem, functionName: 'balanceOf', args: [address] }),
    ]);
    const [factoryAllowance, reserveAllowance, canonicalAllowance, nand] = await Promise.all([
      publicClient.readContract({
        address: BEM,
        abi: A.bem,
        functionName: 'allowance',
        args: [address, FACTORY],
      }).catch(() => 0n),
      state.checkout
        ? publicClient.readContract({
            address: BEM,
            abi: A.bem,
            functionName: 'allowance',
            args: [address, state.checkout],
          }).catch(() => 0n)
        : Promise.resolve(0n),
      state.transistors
        ? publicClient.readContract({
            address: BEM,
            abi: A.bem,
            functionName: 'allowance',
            args: [address, state.transistors],
          }).catch(() => 0n)
        : Promise.resolve(0n),
      state.transistors
        ? publicClient.readContract({
            address: state.transistors,
            abi: A.transistors,
            functionName: 'balanceOf',
            args: [address, 0n],
          }).catch(() => 0n)
        : Promise.resolve(0n),
    ]);
    balances = {
      okb: okb.toString(),
      okbFormatted: formatEther(okb),
      bem: bem.toString(),
      bemFormatted: formatUnits(bem, 8),
      factoryAllowance: factoryAllowance.toString(),
      reserveAllowance: reserveAllowance.toString(),
      canonicalAllowance: canonicalAllowance.toString(),
      nand: nand.toString(),
    };
  }
  const current = nextStep(state);
  return {
    state,
    balances,
    current,
    currentLabel: stepLabel(current),
    funding: {
      okbTarget: '0.25',
      bemTarget: formatUnits(FACTORY_FEE + RESERVE_CHARGE + NAND_CHARGE, 8),
      nandSupply: NAND_SUPPLY.toString(),
      nandPriceBem: formatUnits(NAND_PRICE, 8),
      reserveNand: NAND_RESERVE.toString(),
      receiver: address,
    },
    circuit: {
      template: 'agent-spend',
      gates: spendCircuit().stats.gates,
      depth: spendCircuit().stats.depth,
      inputs: spendCircuit().netlist.nIn,
      outputs: spendCircuit().netlist.nOut,
      bytes: spendCircuit().bytes.length / 2 - 1,
      sha256: '311600a660664000a6dfc2eee62e81e64ec3b3fb93a6693e966e5b7079585ee0',
    },
  };
}

function json(response, code, value) {
  response.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(JSON.stringify(value));
}

async function body(request) {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && url.pathname === '/') {
      const html = await readFile(resolve(here, 'index.html'));
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      response.end(html);
      return;
    }
    if (request.method === 'GET' && url.pathname === '/api/status') {
      return json(response, 200, await status(url.searchParams.get('wallet')));
    }
    if (request.method === 'POST' && url.pathname === '/api/prepare') {
      const input = await body(request);
      if (!isAddress(input.wallet)) return json(response, 400, { error: 'invalid wallet' });
      const state = await loadState();
      return json(response, 200, await buildStep(state, input.wallet, input.signature));
    }
    if (request.method === 'POST' && url.pathname === '/api/confirm') {
      const input = await body(request);
      if (!/^0x[0-9a-fA-F]{64}$/.test(input.hash ?? '')) return json(response, 400, { error: 'invalid tx hash' });
      return json(response, 200, await confirmStep(input.wallet, input.hash));
    }
    if (request.method === 'POST' && url.pathname === '/api/verify') {
      const input = await body(request);
      return json(response, 200, await verifyDeployment(input.wallet));
    }
    return json(response, 404, { error: 'not found' });
  } catch (error) {
    return json(response, 500, { error: error instanceof Error ? error.message : String(error) });
  }
});

const port = Number(process.env.PORT ?? 8810);
server.listen(port, '127.0.0.1', () => {
  console.log(`TapeID X Layer deploy console: http://127.0.0.1:${port}`);
});
