# Deploying TapeID on BNB Chain

Every step that spends money or signs is done by the operator, from the
operator's own machine. Keys never go into this repository, a chat or a server
config file; `.secrets/` is git-ignored.

Test the whole sequence on BNB Chain testnet (chain 97) first, then repeat on
mainnet (chain 56).

## 0. One-command functional testnet demo

For ordinary-user testing before the audited mainnet stack exists:

```bash
pnpm build
cd contracts && forge build
cd ..
node scripts/deploy-bsc-testnet.mjs        # dry run
node scripts/deploy-bsc-testnet.mjs --send # deploy
```

The operator must place a BSC-testnet-funded key in `.secrets/deployer.txt`.
The file is gitignored; the key is never printed or copied into config.

This command deploys a **functional test demo**: mock Durin registry, mock
TapeOut processor and mock 18-decimal USDT, plus the real TapeID registrar,
atomic checkout and package market. It writes the addresses to
`deployments/bsc-testnet-demo.json`. It is not the production Durin/TapeOut
deployment described below.

## 1. Wallets

| Wallet | Holds | Used for |
| --- | --- | --- |
| Deployer | a little BNB for gas | steps 2–3, then hands admin to the multisig |
| Multisig (Safe, 2 of 3) | nothing at first | registry admin, registrar owner, treasury |
| Issuer | a little BNB, topped up | the API's relayer: pays gas for free names |
| Project wallet | ~0.002 BNB | creates the TapeID processor on TapeOut (step 4) |

## 2. Durin registry factory

Durin ships no official factory on BNB Chain, so we deploy its contracts from
source (MIT) with [`scripts/durin/DeployDurinFactory.s.sol`](../scripts/durin/DeployDurinFactory.s.sol):

```bash
git clone https://github.com/namestonehq/durin && cd durin
git submodule update --init --depth 1 lib/openzeppelin-contracts lib/ens-contracts lib/forge-std lib/solidity-stringutils
cp ../tapeid/scripts/durin/DeployDurinFactory.s.sol scripts/
forge script scripts/DeployDurinFactory.s.sol --rpc-url "$BSC_RPC_URL" --broadcast --interactive
```

Put the printed `L2RegistryFactory` address in `config/chains.json` →
`l2.durinRegistryFactory`.

## 3. Registry, registrar, relayer

```bash
cd contracts && forge build && cd ..
node scripts/deploy-root-stack.mjs --root tapeid.eth                # dry run
node scripts/deploy-root-stack.mjs --root tapeid.eth --send         # reads .secrets/deployer.txt
```

This creates the `tapeid.eth` registry (base node `namehash("tapeid.eth")`), deploys
`TapeIDRegistrar` (minimum 3 bytes), adds it as a registrar and, if
`.secrets/issuer.txt` exists, makes the issuer a relayer. It writes
`deployments/tape.json`. Copy the registry and registrar addresses into
`config/chains.json` (`l2.l2Registry`, `l2.registrar`).

Then move the registry admin role and the registrar ownership to the multisig,
and run `node scripts/security-power-inventory.mjs` to confirm nobody else holds
a power.

Verified locally: steps 2 and 3 run end to end against a chain-56 local node,
and `pnpm verify:local` passes with the `tape` root.

## 4. TapeID processor (rule certificates)

On TapeOut (BNB Chain), from the project wallet: create a processor named
`TapeID`, NAND price **0.0002 BNB** (proposed; one certificate burns 45 NAND, so
about 0.0093 BNB with fees). Put the processor and its transistor contract in
`config/chains.json` → `tapeout.processor` / `tapeout.transistors` (or set
`TAPEID_RULES_PROCESSOR` / `TAPEID_RULES_TRANSISTORS`). NAND sale proceeds stay
in the transistor contract until the creator withdraws them.

## 5. Payments and record

`config/payments.json` → `enabled: true` once the scanner has been probed
against the production RPC (`node scripts/payment-rpc-probe.mjs`) and
`scanChunkBlocks` set from the result.

## 6. Paid names

Leave `pricing.purchase.enabled` off until the treasury multisig is set and a
purchase has been made end to end on testnet. An external audit comes before
any money flows through the contracts.
