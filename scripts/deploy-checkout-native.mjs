#!/usr/bin/env node
/**
 * Deploy the native-payment checkout against an existing functional test stack.
 *
 *   node scripts/deploy-checkout-native.mjs --deployment deployments/sepolia-demo.json
 *   node scripts/deploy-checkout-native.mjs --deployment deployments/sepolia-demo.json --send
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, formatEther, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
};
const deploymentPath = resolve(root, arg('deployment', 'deployments/sepolia-demo.json'));
const send = process.argv.includes('--send');
const deployment = JSON.parse(readFileSync(deploymentPath, 'utf8'));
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
    deployment.chain.chainId === 56
      ? { name: 'BNB', symbol: 'BNB', decimals: 18 }
      : deployment.chain.chainId === 97
        ? { name: 'Test BNB', symbol: 'tBNB', decimals: 18 }
        : { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [deployment.chain.rpcUrl] } },
  testnet: deployment.chain.chainId !== 56,
};
const publicClient = createPublicClient({ chain, transport: http(deployment.chain.rpcUrl) });
const wallet = createWalletClient({ account, chain, transport: http(deployment.chain.rpcUrl) });
const artifact = JSON.parse(
  readFileSync(resolve(root, 'contracts/out/TapeIDPackageCheckout.sol/TapeIDPackageCheckout.json'), 'utf8'),
);
const registrar = JSON.parse(
  readFileSync(resolve(root, 'contracts/out/TapeIDRegistrar.sol/TapeIDRegistrar.json'), 'utf8'),
);

const balance = await publicClient.getBalance({ address: account.address });
console.log(
  JSON.stringify(
    {
      mode: send ? 'deploy' : 'dry-run',
      chainId: chain.id,
      deployer: account.address,
      balance: formatEther(balance),
      registrar: deployment.registrar,
      processor: deployment.processor,
      replaces: deployment.checkout,
    },
    null,
    2,
  ),
);
if (!send) process.exit(0);
if (balance === 0n) throw new Error('deployer has no native gas');

const deploymentArgs = deployment.bem ? [
  deployment.registrar,
  deployment.processor,
  account.address,
  deployment.bem,
  account.address,
] : null;
if (!deploymentArgs) {
  throw new Error('deployment.bem is required for the BEM-reserve checkout');
}
const hash = await wallet.deployContract({
  abi: artifact.abi,
  bytecode: artifact.bytecode.object,
  args: deploymentArgs,
});
const receipt = await publicClient.waitForTransactionReceipt({ hash });
if (receipt.status !== 'success' || !receipt.contractAddress) {
  throw new Error(`checkout deployment failed: ${hash}`);
}
console.log(`CheckoutNative ${receipt.contractAddress} tx ${hash}`);

const relayerHash = await wallet.writeContract({
  address: deployment.registrar,
  abi: registrar.abi,
  functionName: 'setRelayer',
  args: [receipt.contractAddress, true],
});
const relayerReceipt = await publicClient.waitForTransactionReceipt({ hash: relayerHash });
if (relayerReceipt.status !== 'success') {
  throw new Error(`setRelayer failed: ${relayerHash}`);
}
console.log(`setRelayer tx ${relayerHash}`);

const output = resolve(root, `deployments/${deployment.chain.name}-checkout-native.json`);
writeFileSync(
  output,
  `${JSON.stringify(
    {
      $comment: 'Native-payment package checkout. One wallet transaction; no ERC-20 approval.',
      chain: deployment.chain,
      deployer: account.address,
      registrar: deployment.registrar,
      processor: deployment.processor,
      checkout: receipt.contractAddress,
      previousCheckout: deployment.checkout,
      transactions: { checkout: hash, setRelayer: relayerHash },
    },
    null,
    2,
  )}\n`,
);
console.log(`record ${output}`);
