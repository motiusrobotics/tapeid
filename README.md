<div align="center">
  <img src="assets/tapeid-avatar-256.png" alt="TapeID" width="128" height="128">
  <h1>TapeID</h1>
  <p><strong>A wallet gives AI hands. TapeID gives it limits.</strong></p>
  <p>Verifiable names and spending rules for AI agents on X Layer.</p>

  [Website](https://tapeid.xyz) · [X](https://x.com/TapeId_AI) · [Claim a free name](https://tapeid.xyz/claim) · [Rules](https://tapeid.xyz/rules)
</div>

## What TapeID is

AI agents can hold wallets and move money. What they still lack is a portable answer to three questions:

1. Who is this agent?
2. What wallet does it control?
3. Under exactly what rules may it spend?

TapeID turns those answers into public, replayable evidence. A `.tapeid.eth` name is owned by a wallet, and an AI spending guard is taped out as a TapeOut circuit on X Layer. The rule and its result can be inspected and recomputed instead of trusted.

This repository is the independent implementation submitted to the **X Layer × TapeOut Hackathon**. It is not an official TapeOut or OKX product.

## Live on X Layer

- **Registry:** `0xda6915474d2baded0d8629a3a01deb423dd6f5e2`
- **Registrar:** `0xca04cdb42133c112be827fe4d4b626a1ea52c309`
- **TapeID processor:** `0xba2bdac7d42d1b141cf43e8b5d0a9ffb19fc91c0`
- **NAND token:** `0x165320d844b38f3b8408576d7ad7ea87206aab9d`
- **Guard circuit:** `#1`, 45 NAND gates, 10 inputs → 2 outputs
- **Circuit SHA-256:** `311600a660664000a6dfc2eee62e81e64ec3b3fb93a6693e966e5b7079585ee0`
- **Exhaustive verification:** 1,024 / 1,024 input cases matched

Deployment receipts and evidence:

- [`deployments/xlayer-registry.json`](deployments/xlayer-registry.json)
- [`deployments/xlayer-registry-evidence.md`](deployments/xlayer-registry-evidence.md)
- [`deployments/xlayer-processor.json`](deployments/xlayer-processor.json)
- [`deployments/xlayer-processor-evidence.md`](deployments/xlayer-processor-evidence.md)

## Free names

The current campaign opens **500 free `.tapeid.eth` names**:

- No registration fee; the user pays X Layer gas.
- Claimants quote the official campaign post on X.
- The API verifies the quoted post, author and required campaign signals.
- One wallet, one X account and one post can each activate once.
- 50 claims per day, 500 total.

Claim at [tapeid.xyz/claim](https://tapeid.xyz/claim).

## How it works

```text
X quote proof
    ↓
wallet-owned .tapeid.eth name
    ↓
signed name card
    ↓
TapeOut spending-guard circuit on X Layer
    ↓
onchain evaluation + decision receipt
```

The spending guard answers a concrete question:

> Is this payment within today's budget, does it need approval, or must it be denied?

Applications can evaluate the circuit through the TapeID API. Enforcement applies when signing through the TapeID signer or a compatible smart account; an unrelated wallet can bypass any off-chain signer.

## Repository

```text
apps/api/          Public API, evaluation, registration and social proof
apps/mcp/          MCP server for agent integrations
apps/signer/       Fail-closed signing guard
apps/web/          Next.js website and claim flow
contracts/         Registry, registrar, checkout and market contracts
packages/core/     Names, cards, pricing, signatures and shared formats
packages/circuit/  Rule compiler, guard circuit and evaluation helpers
deploy/            X Layer deployment tooling
deployments/       Public receipts and verification evidence
config/            Network, campaign, pricing and limit configuration
docs/              Architecture, economics, trust model and API documentation
```

## Local verification

```bash
pnpm install
pnpm typecheck
pnpm test
```

The relevant checks in this hackathon build are:

- Solidity: 74 / 74 tests passing
- API TypeScript: passing
- Web TypeScript: passing
- Public discovery and MCP initialization: passing
- X Layer circuit bytes and hashes: verified against deployment receipts

## Trust boundaries

TapeID is an early production deployment, not an audited financial custodian.

- The project does not hold user assets.
- The user keeps custody of the wallet and name.
- The guard limits payments only when enforcement passes through the TapeID signer or a supported smart account.
- The public API and website remain availability dependencies for convenience features.
- No external security audit has been completed.

## License

Released under the MIT License. Third-party notices are in [`NOTICE`](NOTICE).
