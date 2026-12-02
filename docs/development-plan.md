# TapeID development plan

> Goal: make every user journey shown in the TapeID purchase-flow explainer
> work as a real product, while keeping the economic model honest.
>
> Status: planning document, 2026-11-11. TapeID is not deployed. This plan does
> not turn planned behaviour into a current claim.
>
> Scope decision, 2026-11-11: API billing, subscriptions and creator payouts
> are deferred. They remain documented in the economic model but are not part
> of the current build or launch-critical path.
>
> Network decision, 2026-11-11: the live TapeID contracts target BNB Chain
> (chain id 56).
>
> Implementation status, 2026-11-11: the complete identity-package flow now
> runs on the local Anvil stack. This is code completion, not a public launch:
> BNB Chain addresses, external review and an operational rollout are still
> required before mainnet use.
>
> Testnet status, 2026-11-12: a one-command BSC-testnet functional deployment
> is prepared in `scripts/deploy-bsc-testnet.mjs`. It has not run because the
> workspace has no funded deployer key in `.secrets/deployer.txt`. No private
> key was requested in chat or written by the agent.

## 1. Current baseline

The repository is healthy enough to extend. On 2026-11-11, `pnpm check` passed:

- TypeScript build and type checks passed.
- 656 TypeScript tests passed.
- 65 Solidity contract tests passed.
- Public-claim checks passed.
- The web app passed its English-only check.

The current system already has:

- name validation, reserved names and pricing rules;
- free-name and paid-name quote APIs;
- EIP-712 registration signatures;
- a registrar contract and an append-only record contract;
- name cards with signed publication and version history;
- resolver and API reads;
- a single spending-rule certificate attached through `tapeid.rules`;
- NAND purchase and tape-out transaction preparation;
- on-chain verification of the certificate;
- payment replay against that rule;
- web, API, MCP and signer applications;
- local and contract tests.

The current system does not have:

- multiple circuits attached to one name;
- a first-class identity-package data model;
- atomic checkout for a name plus circuits;
- active pre-signature enforcement;
- a reliable one-sentence rule editor;
- package transfer or resale;
- marketplace fees or creator payouts;
- paid API plans or metering;
- a production deployment.

## 2. Product definition

A TapeID package is:

```text
one name
  + one or more Circuit NFTs
  + signed configuration for each circuit
  + the public card and ownership record
  + the history of signed configuration versions
```

Example:

```text
atlas.tapeid.eth
├── Payment Guard Circuit #17
├── API Permission Circuit #42
└── Game Behaviour Circuit #99
```

The name is the stable identity. Circuits are capability modules. A circuit's
logic is immutable after tape-out. Budgets, allowlists, expiry, pause state and
similar parameters may change through signed card versions when the circuit
supports those inputs.

The product thesis is broader than names:

> Agent ID answers **who the agent is**. An agentic wallet answers **which
> account can act and what platform-wide limits apply**. TapeID answers **what
> this specific agent may do and whether a particular action followed those
> rules**.

TapeID therefore integrates with external Agent IDs and wallets instead of
competing with them. See
[`agentic-wallet-thesis.md`](agentic-wallet-thesis.md).

## 3. The nine-step acceptance target

The development target is the complete flow in the explainer.

### Step 1: Search a name

Acceptance:

- the user enters one label and sees availability, policy errors, price,
  included circuits and renewal or expiry rules;
- available alternatives are checked against the same rules;
- search never reserves or charges anything.

Current status: mostly built, needs package contents and revised copy.

### Step 2: Choose the identity package

Acceptance:

- the user selects a base name plus zero or more circuits;
- each circuit shows its purpose, inputs, outputs and price;
- the total shows name price, circuit prices, on-chain fees and taxes if any;
- the user can compare a minimal package and a recommended package.

Current status: missing package builder.

### Step 3: Generate an order and lock the name

Acceptance:

- one active quote exists per normalized name;
- the reservation is bound to one wallet and one package version;
- the reservation expires after 10-15 minutes;
- creating a quote cannot overwrite another wallet's active reservation;
- the PostgreSQL implementation uses a unique constraint, not only an
  in-memory map;
- the relayer-only registrar means direct callers cannot bypass the active
  reservation.

Current status: paid name quotes exist, but package and multi-instance
reservation semantics do not.

### Step 4: Agentic wallet signs

Acceptance:

- the site supports an injected wallet and the existing Privy wallet;
- a generic agentic-wallet adapter supports typed-data signing, transaction
  sending and receipt waits;
- if the wallet supports EIP-5792 or smart-account calls, the checkout can be
  sent as one atomic user operation;
- wrong-chain state is detected before signing;
- cancellation produces a clear no-charge result.

Current status: basic injected and Privy support exists; package and batch
signing do not.

### Step 5: Mint the name and circuits atomically

Acceptance:

- one user confirmation creates the name and all selected circuits;
- if any part fails, no partial package is left behind;
- the resulting receipt lists every name and circuit token id;
- retries cannot charge or mint twice;
- a fallback flow never hides the fact that it needs multiple confirmations.

Current status: missing. Current registration, stablecoin payment, NAND mint
and tape-out are separate transactions.

This requires a technical spike before implementation. There are two viable
approaches:

1. **Atomic smart-account batch, preferred.** The user's wallet submits a
   single EIP-5792 or smart-account operation containing NAND purchase,
   tape-out and name registration.
2. **Checkout contract fallback.** An audited checkout contract performs the
   registration and circuits in one transaction, then transfers the assets to
   the buyer.

The second option adds fund custody and a larger attack surface. Use it only if
the wallet-batch route cannot be supported.

### Step 6: Name resolves to the owner

Acceptance:

- entering `atlas.tapeid.eth` in a supported wallet resolves to the package
  owner;
- changing the owner changes resolution without requiring the old owner;
- the resolved address and the API response agree;
- a resolver failure never resolves to a guessed or stale address.

Current status: name records exist, but package ownership and transfer-aware
resolution do not.

### Step 7: AI uses the circuit before paying

Acceptance:

- an evaluation endpoint accepts `name`, proposed transaction, current spend
  and approval context;
- it resolves every active circuit and returns `allow`, `ask` or `deny`, with
  the circuit id, input word and result hash;
- the TapeID signer refuses denied actions;
- `ask` requires an explicit human approval and records that approval;
- an allowed evaluation is short-lived and replay-resistant;
- auditing the same request later returns the same deterministic result.

Current status: after-the-fact payment replay exists, but active enforcement
does not.

The product may only say "blocks a payment" when the action is attempted
through the TapeID signer or a supported smart account. Other wallets can bypass
the rule, and the UI must say so.

### Step 8: Change settings in one sentence

Acceptance:

- a user can enter: "每天最多花 100 美元，名单里的地址不用问我";
- the system produces a structured diff, circuit selection, new input values
  and every signature required;
- the user reviews the diff before publishing;
- parameter changes publish a new signed card version;
- adding entirely new logic produces a new Circuit NFT instead of pretending
  the old circuit changed.

Current status: card versions exist; natural-language intent parsing and
multi-circuit updates do not.

### Step 9: Sell the whole package

Acceptance:

- the seller signs one listing transaction;
- the market verifies ownership of the name and every attached circuit;
- one purchase transfers the entire package;
- old sessions, approvals and activation state are cleared;
- the new owner completes rebinding before the package is active;
- the market charges a disclosed 2.5%-3% fee;
- a failed transfer leaves the name and circuits with the seller.

Current status: missing.

## 4. Recommended architecture

The implemented local architecture keeps the existing name registry as the
identity token. The atomic checkout mints the name and every selected circuit
in one transaction. The market transfers the name and every circuit together,
then updates the chain and mainnet address records to the buyer. The market
must therefore be registered as a registry registrar; that power is limited by
its immutable code to package settlement.

### 4.1 Package identity

Prefer a name-controlled package account, such as an ERC-6551-style account
derived from the name NFT:

```text
user wallet
  owns name NFT
  controls name-bound package account
  package account owns Circuit NFTs
```

This gives the desired resale behaviour: transferring the name transfers
control of the account and everything attached to it. Listing the package
becomes one asset transfer, not an unreliable sequence of NFT transfers.

Before implementation, run a contract spike to answer:

- can the registry name token control such an account?
- can TapeOut mint a circuit to the package account?
- can the account call `mint` and `tapeout` atomically?
- can an owner transfer the name without moving unrelated assets?
- can the resolver read the current package owner after transfer?

The ERC-6551-style account remains the preferred upgrade if the registry gains
stable account support. The current atomic market path avoids introducing a
second ownership wrapper before that review.

### 4.2 Package data

Add a package model that is independent of UI and chain adapters:

```ts
interface TapeIDPackage {
  name: string;
  version: number;
  circuits: AttachedCircuit[];
  createdAt: string;
  updatedAt: string;
}

interface AttachedCircuit {
  role: string;
  chainId: number;
  processor: `0x${string}`;
  circuitId: string;
  template: string;
  active: boolean;
  configurationHash: `0x${string}`;
}
```

Card compatibility plan:

1. Keep reading `tapeid.rules` for the current single spending guard.
2. Add `tapeid.circuits` as the canonical multi-circuit list.
3. During migration, if only `tapeid.rules` exists, present it as one circuit.
4. Do not delete or reinterpret existing fields.
5. Validate that every circuit exists, is owned by the correct package account
   or owner, and matches its declared template.

### 4.3 Configuration versions

Circuit logic and circuit configuration are separate:

- Circuit NFT: immutable logic.
- Signed card version: budget, allowlist, expiry and other parameter inputs.
- Evaluation receipt: input word, output word and card-version hash.

This separation lets users change limits without minting a new circuit and
preserves a complete audit trail.

### 4.4 Active enforcement boundary

There are three levels:

1. **Record only:** current replay after a payment. It cannot stop money.
2. **Signer guard:** the TapeID signer asks the evaluator before signing. This
   can stop actions that go through the signer.
3. **Smart-account guard:** a supported account checks policy inside the
   transaction path. This can enforce rules for actions that use that account.

Ship level 1 first, level 2 next, and level 3 only after contract review.
Never describe arbitrary external wallets as protected.

## 5. Workstreams and delivery order

### Phase 0: Decisions and contract spike

Estimated effort: 2-3 developer days.

Tasks:

- use BNB Chain as the live-contract target (decided 2026-11-11);
- define an external Agent ID and wallet binding that does not replace `.ai`,
  ENS or the user's wallet identity;
- prototype package-account ownership;
- prototype one-user-operation batch mint;
- test registry transfer semantics;
- decide whether fixed name registration is required or a package wrapper is
  needed.

Exit criteria:

- a local test proves ownership and transfer behaviour;
- a local test proves the mint path is atomic, or documents why it cannot be;
- the chain and account architecture are written down.

### Phase 1: Package model and read APIs

Estimated effort: 4-6 developer days.

Progress: complete locally. The core package model, legacy
`tapeid.rules` compatibility, API responses and name-page rendering are
implemented and tested.

Tasks:

- add package and attached-circuit validation to `packages/core`;
- add package types to API responses;
- add `GET /v1/names/:name/package`;
- add package cards to the name page;
- render one or multiple circuits;
- preserve `tapeid.rules` as a compatibility attachment;
- add migration and malformed-data tests.

Exit criteria:

- one name can publicly show multiple validated circuits;
- a malformed, duplicate or mismatched circuit cannot be silently displayed;
- all existing single-rule tests still pass.

### Phase 2: Package builder and reservation

Estimated effort: 5-7 developer days.

Tasks:

- add package templates: minimal, payment guard, API guard, custom;
- add `POST /v1/packages/quote`;
- add an active reservation table with a unique normalized-name constraint;
- bind a reservation to owner, package version and expiry;
- validate reservations across multiple API instances;
- show total price and all fees in one review screen;
- add cancellation and expired-reservation tests.

Exit criteria:

- two wallets cannot hold the same active reservation;
- changing the package invalidates or atomically replaces the quote;
- an expired quote cannot settle.

Progress: complete locally. The builder, template catalogue, quote store and
one-live-label reservation exist in both memory and PostgreSQL repositories.

### Phase 3: Atomic checkout

Estimated effort: 8-12 developer days.

Tasks:

- add a wallet adapter for EIP-5792 or smart-account batch calls;
- prepare name, NAND and tape-out calls in one atomic batch;
- map each receipt log to the resulting token ids;
- persist the full purchase receipt;
- implement idempotency and duplicate-submit protection;
- show a clear fallback path when the wallet cannot batch;
- add local chain and wallet-provider tests.

Exit criteria:

- one wallet confirmation completes a name plus at least one circuit;
- forced failure of any sub-step leaves nothing minted or charges a documented
  recoverable fee;
- repeated submission does not create duplicate assets.

Progress: complete locally. `TapeIDPackageCheckout` mints the name and all
circuits atomically, refunds excess native currency and rolls back every step
when any call fails.

### Phase 4: Resolution and package ownership

Estimated effort: 4-6 developer days.

Tasks:

- expose package owner through the resolver;
- keep API and resolver reads consistent;
- verify package ownership before showing active circuits;
- invalidate stale caches after transfer;
- add transfer and stale-record tests.

Exit criteria:

- wallets resolve the name to the current owner;
- stale ownership cannot make a circuit appear active;
- existing names still resolve.

Progress: complete locally. Whole-package settlement transfers the name and
circuits in one transaction and updates the chain and mainnet address records
to the buyer.

### Phase 5: Active signer guard

Estimated effort: 8-10 developer days.

Tasks:

- add `POST /v1/evaluate`;
- resolve all enabled circuits;
- evaluate each circuit against the proposed action;
- combine decisions with explicit precedence: any `deny` wins, then `ask`;
- issue a short-lived signed evaluation receipt;
- integrate the signer guard before transaction signing;
- add human-approval capture for `ask`;
- prevent replay across action hash, chain and expiry;
- add MCP tools for evaluation and guarded signing.

Exit criteria:

- denied actions do not produce a signature;
- unchanged requests evaluate identically;
- every allowed payment has a receipt linking name, circuit and card version;
- bypass limitations are visible in UI and docs.

Progress: complete locally. `/v1/packages/:name/evaluate` verifies each known
template against the live circuit, returns a deterministic receipt hash, and
the signer exposes `guard_payment`, which refuses to sign `ask`, `deny` or
`unproven` decisions.

### Phase 6: One-sentence configuration changes

Estimated effort: 5-7 developer days.

Tasks:

- add `POST /v1/package/interpret`;
- parse intent into an allowlisted structured operation, never raw code;
- produce a human-readable diff before execution;
- map parameter changes to a new signed card version;
- map new logic to circuit-template compilation and a new Circuit NFT;
- add confirmation and rollback for failed publication;
- test ambiguous, dangerous and unsupported instructions.

Exit criteria:

- "raise today's cap to $200" changes only the cap;
- "allow this address" changes only the allowlist;
- "add an API rule" creates a new circuit;
- no natural-language sentence can silently publish an unrelated change.

Progress: complete locally for supported parameters. The API returns a
reviewable diff; the card editor applies it to the signed draft. Instructions
outside the supported parameter grammar remain an explicit new-circuit path.

### Phase 7: Package marketplace

Estimated effort: 10-15 developer days.

Tasks:

- implement listing creation and cancellation;
- verify name plus circuit ownership at list and purchase time;
- transfer the package atomically;
- clear stale sessions, approvals and activation;
- record a new package owner and rebinding state;
- collect the marketplace fee;
- index sale history;
- build buy, sell and listing pages;
- add reentrancy, failed-transfer and ownership-race tests.

Exit criteria:

- one purchase transfers the complete package;
- a broken package cannot be listed;
- a partial transfer is impossible;
- the new owner must rebind before guarded use.

Progress: complete locally. `TapeIDPackageMarket` lists and buys a complete
package atomically, collects the configured fee, updates resolution, and the
browser exposes a local market page.

### Phase 8: Deferred commercial layer

This phase is intentionally outside the current implementation scope.

Estimated effort: 7-10 developer days.

Tasks:

- add API keys and usage accounting;
- implement free monthly evaluation allowance;
- implement paid plans or x402-compatible metering;
- record creator attribution per circuit;
- implement creator revenue share from real revenue;
- expose revenue and usage metrics;
- add refunds, failed-payment and quota tests.

Exit criteria:

- usage is charged only after the published free allowance;
- creator payouts reconcile to actual receipts;
- no holder receives passive yield;
- no platform token is required.

The identity-package product must be able to operate before this phase. During
the first beta, evaluation can remain free within a measured internal quota.
Paid API plans, subscriptions and creator payouts are added only after usage and
cost data exist.

### Phase 9: Security and closed beta

Estimated effort: 10-15 developer days plus external review.

Tasks:

- external review of package account, checkout and marketplace;
- load testing for search, resolution and evaluation;
- incident response and emergency pause design;
- backup and reconciliation procedures;
- privacy review;
- public claims and pricing disclosure;
- mainnet cutover and monitoring.

Exit criteria:

- no critical or high unresolved audit finding;
- every public claim is backed by a deployed transaction or reproducible test;
- a rollback plan exists;
- support and incident ownership are named.

## 6. Effort estimate

For one experienced full-stack/contract developer with part-time design help:

| Milestone | Time |
| --- | --- |
| Local technical proof | 2-3 weeks |
| Closed alpha: search to one-circuit package | 4-6 weeks |
| Feature-complete beta without billing or creator payouts | 8-12 weeks |
| Production candidate with external review | 12-16 weeks |

The critical path is not UI. It is:

```text
package ownership model
  -> atomic mint
  -> transfer-aware resolution
  -> active signer guard
  -> atomic resale
  -> audit
```

Marketplace and subscriptions must not be pulled ahead of these dependencies.

## 7. Priority order

### P0: Required to make the explainer true

1. Package data model.
2. Package builder and reservation.
3. Atomic mint.
4. Transfer-aware resolution.
5. Active signer enforcement.
6. One-sentence parameter changes.
7. Whole-package resale.

### P1: Deferred commercial expansion

1. Usage metering and free allowance.
2. Paid API plans.
3. Creator attribution and payout ledger.
4. Branded KOL drops.
5. Revenue and cost dashboards.

These items are recorded so they are not forgotten. They do not block the
closed beta.

### P2: Later expansion

1. More circuit templates.
2. Smart-account on-chain enforcement.
3. Enterprise private circuits.
4. Name renewals and expiry premiums.
5. Advanced marketplace liquidity.

## 8. Test plan

Every phase must add tests at the lowest useful layer.

### Unit tests

- package validation;
- reservation state machine;
- decision precedence;
- action hash and replay prevention;
- natural-language diff generation;
- fee calculations.

### Contract tests

- atomic mint success and rollback;
- package ownership transfer;
- stale resolver and cache handling;
- listing cancellation;
- failed purchase leaves assets with seller;
- fee and payout accounting.

### Integration tests

- search to quote;
- quote to wallet batch;
- wallet batch to minted package;
- resolution by current owner;
- evaluate to signer allow/ask/deny;
- one-sentence edit to signed card version;
- list to purchased package;
- resale to successful rebind.

### Adversarial tests

- prompt-injected "ignore the budget" instructions;
- duplicate and replayed evaluation receipts;
- circuit/name ownership mismatch;
- package substitution after quote;
- concurrent purchase of the same name;
- sale of a package with a revoked or missing circuit;
- stale owner resolution;
- direct wallet bypass attempting to claim it is protected.

## 9. Metrics for launch

Product correctness:

- create-package completion rate;
- package mint failure rate;
- duplicate-charge count, target zero;
- resolution mismatch count, target zero;
- evaluation reproduction failures, target zero.

Usage:

- active guarded agents;
- evaluations per active agent;
- circuits per active package;
- share of packages with two or more circuits;
- 7-day and 30-day retention.

Commercial:

- paid conversion;
- repeat circuit purchase;
- API renewal;
- marketplace sale completion;
- creator payouts;
- gross margin after infrastructure and support.

## 10. Explicit non-goals for the first beta

- no platform token;
- no lending;
- no staking yield;
- no random boxes;
- no promise that an arbitrary external wallet is blocked;
- no claim that an off-chain card record is independent of TapeID;
- no marketplace before package ownership is proven;
- no permanent prices before deployed costs are measured.
- no API billing or creator payouts in the current build.

## 11. First implementation batch

The first code batch should contain only the work needed to retire the largest
architectural risks:

1. Package types and compatibility parsing.
2. A package account proof on a local chain.
3. An atomic mint proof using a supported wallet-batch mechanism.
4. A transfer-aware ownership proof.
5. One local integration test covering name + circuit + transfer + resolve.

Do not start with marketplace UI or natural-language editing until those five
proofs pass.

## 12. Definition of complete

The explainer is considered implemented only when a new user can, on the chosen
public network:

1. search a name;
2. select a package with multiple circuits;
3. reserve it;
4. sign once in a supported agentic wallet;
5. receive the name and all circuits atomically;
6. resolve the name to the current owner;
7. have an AI action evaluated and blocked when denied;
8. change supported settings with a signed, previewed update;
9. sell and transfer the entire package atomically.

Anything less must be labelled according to what actually exists.
