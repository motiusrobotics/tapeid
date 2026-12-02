#!/usr/bin/env node
/**
 * Copy confirmed X Layer addresses from the browser deployment record into the
 * public configuration. Fails closed: a missing address never becomes "0x".
 *
 *   node scripts/apply-xlayer-deployment.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAddress } from 'viem';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const deployment = JSON.parse(
  await readFile(resolve(root, 'deployments/xlayer-production.json'), 'utf8'),
);
const chainsPath = resolve(root, 'config/chains.json');
const chains = JSON.parse(await readFile(chainsPath, 'utf8'));

const required = {
  registryFactory: deployment.registryFactory,
  l2Registry: deployment.registry,
  registrar: deployment.registrar,
  packageCheckout: deployment.checkout,
  packageMarket: deployment.market,
};

for (const [name, address] of Object.entries(required)) {
  if (!isAddress(address)) {
    throw new Error(`${name} is not a confirmed address in deployments/xlayer-production.json`);
  }
}
if (deployment.circuitId === null || deployment.circuitId === undefined) {
  throw new Error('the guard circuit id is missing; tape-out has not been confirmed');
}
if (chains.l2.chainId !== 196 || chains.tapeout.chainId !== 196) {
  throw new Error('config/chains.json is not set to X Layer chain 196');
}

chains.l2.durinRegistryFactory = deployment.registryFactory;
chains.l2.l2Registry = deployment.registry;
chains.l2.registrar = deployment.registrar;
chains.l2.packageCheckout = deployment.checkout;
chains.l2.packageMarket = deployment.market;
chains.tapeout.processor = deployment.processor;
chains.tapeout.transistors = deployment.transistors;
chains.tapeout.defaultCircuitId = deployment.circuitId;

await writeFile(chainsPath, `${JSON.stringify(chains, null, 2)}\n`);
console.log(
  JSON.stringify(
    {
      chainId: deployment.chain.chainId,
      registry: deployment.registry,
      registrar: deployment.registrar,
      recordRegistry: deployment.recordRegistry,
      checkout: deployment.checkout,
      market: deployment.market,
      processor: deployment.processor,
      circuitId: deployment.circuitId,
      demoName: deployment.demoName,
      verified: Boolean(deployment.verified),
    },
    null,
    2,
  ),
);
