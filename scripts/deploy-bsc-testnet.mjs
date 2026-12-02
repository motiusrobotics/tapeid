#!/usr/bin/env node
/**
 * Deploy the complete functional TapeID test stack to a supported testnet.
 *
 * This uses local test implementations of Durin and TapeOut so ordinary users
 * can exercise the product before the audited mainnet stack exists. It is a
 * DEMO deployment, not a production registry or TapeOut processor.
 *
 *   node scripts/deploy-bsc-testnet.mjs         # dry run
 *   node scripts/deploy-bsc-testnet.mjs --send  # deploy
 *   node scripts/deploy-bsc-testnet.mjs --network sepolia --send
 *
 * The deployer key is read from .secrets/deployer.txt, which is gitignored. It
 * is never printed, copied into a config file or written into a deployment
 * record.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPublicClient,
  createWalletClient,
  formatEther,
  http,
  namehash,
  zeroAddress,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const here = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(here, '..');
const send = process.argv.includes('--send');
const networkArgIndex = process.argv.indexOf('--network');
const networkName =
  (networkArgIndex >= 0 ? process.argv[networkArgIndex + 1] : undefined) ??
  process.env.TAPEID_TESTNET_NETWORK ??
  'bsc-testnet';
const keyPath = resolve(
  rootDir,
  process.env.TAPEID_DEPLOYER_KEY_FILE ?? '.secrets/deployer.txt',
);
if (!existsSync(keyPath)) {
  throw new Error(
    'missing .secrets/deployer.txt. Put a BSC-testnet-funded key there yourself; never send the key in chat.',
  );
}
const key = readFileSync(keyPath, 'utf8').match(/0x[0-9a-fA-F]{64}/)?.[0];
if (!key) throw new Error('.secrets/deployer.txt does not contain a 32-byte hex key');

const brand = JSON.parse(readFileSync(resolve(rootDir, 'config/brand.json'), 'utf8'));
const networks = {
  'bsc-testnet': {
    id: 97,
    name: 'BNB Chain Testnet',
    nativeCurrency: { name: 'Test BNB', symbol: 'tBNB', decimals: 18 },
    rpcEnv: 'BSC_TESTNET_RPC_URL',
    rpcUrl: 'https://bsc-testnet-rpc.publicnode.com',
    explorer: 'https://testnet.bscscan.com',
    explorerName: 'BscScan Testnet',
    output: 'bsc-testnet-demo.json',
    balanceUnit: 'tBNB',
  },
  sepolia: {
    id: 11155111,
    name: 'Ethereum Sepolia',
    nativeCurrency: { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
    rpcEnv: 'SEPOLIA_RPC_URL',
    rpcUrl: 'https://ethereum-sepolia-rpc.publicnode.com',
    explorer: 'https://sepolia.etherscan.io',
    explorerName: 'Etherscan Sepolia',
    output: 'sepolia-demo.json',
    balanceUnit: 'Sepolia ETH',
  },
};
const network = networks[networkName];
if (!network) {
  throw new Error(`unsupported network "${networkName}"; use bsc-testnet or sepolia`);
}
const rpcUrl = process.env[network.rpcEnv] ?? network.rpcUrl;
const chain = {
  id: network.id,
  name: network.name,
  nativeCurrency: network.nativeCurrency,
  rpcUrls: { default: { http: [rpcUrl] } },
  blockExplorers: { default: { name: network.explorerName, url: network.explorer } },
  testnet: true,
};
const account = privateKeyToAccount(key);
const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
const wallet = createWalletClient({ account, chain, transport: http(rpcUrl) });

const artifact = (path) =>
  JSON.parse(readFileSync(resolve(rootDir, `contracts/out/${path}.json`), 'utf8'));

const LOCAL_REGISTRY = artifact('LocalL2Registry.sol/LocalL2Registry');
const REGISTRAR = artifact('TapeIDRegistrar.sol/TapeIDRegistrar');
const TRANSISTORS = artifact('MockTapeOut.sol/MockTransistors');
const PROCESSOR = artifact('MockTapeOut.sol/MockProcessor');
const PAYMENT_TOKEN = artifact('MockUSDT.sol/MockUSDT');
const CHECKOUT = artifact('TapeIDPackageCheckout.sol/TapeIDPackageCheckout');
const MARKET = artifact('TapeIDPackageMarket.sol/TapeIDPackageMarket');

const baseNode = namehash(brand.rootName);
const balance = await publicClient.getBalance({ address: account.address });
console.log(
  JSON.stringify(
    {
      mode: send ? 'deploy' : 'dry-run',
      network: networkName,
      chainId: network.id,
      deployer: account.address,
      balance: formatEther(balance),
      balanceUnit: network.balanceUnit,
      rootName: brand.rootName,
      baseNode,
      note: 'Functional testnet demo: mock Durin registry, mock TapeOut processor and mock USDT.',
    },
    null,
    2,
  ),
);
if (!send) process.exit(0);
if (balance === 0n) {
  throw new Error(`deployer ${account.address} has no ${network.balanceUnit}`);
}

async function deploy(label, contract, args = []) {
  const hash = await wallet.deployContract({
    abi: contract.abi,
    bytecode: contract.bytecode.object,
    args,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success' || !receipt.contractAddress || receipt.contractAddress === zeroAddress) {
    throw new Error(`${label} deployment failed: ${hash}`);
  }
  console.log(`${label} ${receipt.contractAddress} tx ${hash}`);
  return { address: receipt.contractAddress, txHash: hash };
}

async function write(label, address, contract, functionName, args = []) {
  const hash = await wallet.writeContract({
    address,
    abi: contract.abi,
    functionName,
    args,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${label} failed: ${hash}`);
  console.log(`${label} tx ${hash}`);
  return hash;
}

const registry = await deploy('LocalL2Registry', LOCAL_REGISTRY, [baseNode]);
const registrar = await deploy('TapeIDRegistrar', REGISTRAR, [
  registry.address,
  brand.productName,
  '1',
  account.address,
  3n,
]);
const paymentToken = await deploy('MockUSDT', PAYMENT_TOKEN);
await write('mint test USDT', paymentToken.address, PAYMENT_TOKEN, 'mint', [
  account.address,
  1_000_000n * 10n ** 18n,
]);
const transistors = await deploy('MockTransistors', TRANSISTORS, [paymentToken.address]);
const processor = await deploy('MockProcessor', PROCESSOR, [transistors.address]);
await write('setProcessor', transistors.address, TRANSISTORS, 'setProcessor', [processor.address]);

// Testnet-only quote signing: the API uses the same key from the environment.
const checkout = await deploy('TapeIDPackageCheckout', CHECKOUT, [
  registrar.address,
  processor.address,
  account.address,
  paymentToken.address,
  account.address,
]);
await write('approve BEM reserve', paymentToken.address, PAYMENT_TOKEN, 'approve', [
  checkout.address,
  100_000n * 10n ** 18n,
]);
await write('fund BEM reserve', checkout.address, CHECKOUT, 'fundReserve', [
  100_000n * 10n ** 18n,
]);
const market = await deploy('TapeIDPackageMarket', MARKET, [account.address, 300n]);

await write('addRegistrar(registrar)', registry.address, LOCAL_REGISTRY, 'addRegistrar', [registrar.address]);
await write('addRegistrar(market)', registry.address, LOCAL_REGISTRY, 'addRegistrar', [market.address]);
await write('setRelayer(issuer)', registrar.address, REGISTRAR, 'setRelayer', [account.address, true]);
await write('setRelayer(checkout)', registrar.address, REGISTRAR, 'setRelayer', [checkout.address, true]);

const deployment = {
  $comment:
    `${networkName} functional demo. Mock Durin/TapeOut/USDT; not a production registry or processor.`,
  chain: {
    name: networkName,
    chainId: network.id,
    rpcUrl,
    explorer: network.explorer,
  },
  rootName: brand.rootName,
  baseNode,
  deployer: account.address,
  registry: registry.address,
  registrar: registrar.address,
  processor: processor.address,
  transistors: transistors.address,
  paymentToken: paymentToken.address,
  checkout: checkout.address,
  market: market.address,
  transactions: { registry, registrar, transistors, processor, paymentToken, checkout, market },
};
const output = resolve(rootDir, `deployments/${network.output}`);
writeFileSync(output, `${JSON.stringify(deployment, null, 2)}\n`);
console.log(`record ${output}`);
