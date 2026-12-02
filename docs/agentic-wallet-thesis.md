# TapeID and the agentic-wallet stack

> Positioning note, 2026-11-11. This is a product thesis, not a claim that the
> integrations below are already live.

## Core message

**A wallet gives AI hands. TapeID gives it limits.**

Chinese:

> 钱包给 AI 一双手，TapeID 给它底线。

Supporting lines:

- **Prompt is not a permission.**
- **Don't trust the model. Check the circuit.**
- **Agent ID is its name. The wallet is its hands. TapeID is the boundary.**
- **Autonomy without proof is just trust.**

The category definition remains precise: TapeID is the verifiable policy and
evidence layer for agentic wallets. The slogan is the emotional entrance; the
category is what investors and developers use to place the company.

## 1. The shift

AI agents are moving from answering questions to holding wallets, paying for
services, executing jobs and operating continuously. That changes the trust
problem.

For a chatbot, the main question is: **is the answer useful?**

For an agentic wallet, the questions become:

- Which agent is acting?
- Which wallet is it allowed to use?
- What is it allowed to buy, call, sign or transfer?
- How much may it spend, for which purpose and for how long?
- Was a human required to approve this action?
- Can a third party reproduce the decision after the fact?
- What happens when the identity or service changes hands?

An address alone cannot answer those questions.

## 2. What Agent ID and Agentic Wallets already solve

Binance's public Agentic Wallet integration provides several important
primitives:

- a `.ai` Agent ID bound to a wallet;
- domain resolution to the wallet address;
- a wallet dedicated to the agent rather than the owner's main wallet;
- daily transaction limits;
- separate quotas for DeFi, prediction markets and x402 payments;
- a separate Developer Mode limit for external contract calls and signatures;
- session expiry and risk policies.

This is strong evidence that the market is moving toward wallet-level agent
identity and bounded authority.

The public Binance material also exposes the next gap. Most controls are:

- wallet-wide rather than specific to one agent task;
- configured inside one application;
- coarse categories rather than portable behaviour rules;
- enforced by a platform, without a general proof of which rule was applied;
- difficult to transfer with an agent, service or game character;
- difficult for another application or auditor to reproduce independently.

The wallet can say **who may sign** and **how much value may move today**. It
does not yet give every agent a portable, verifiable rulebook.

Sources:

- <https://github.com/binance/binance-skills-hub/tree/main/skills/binance-web3/binance-agentic-wallet>
- <https://github.com/binance/binance-skills-hub/blob/main/skills/binance-web3/binance-agentic-wallet/references/wallet-setting.md>
- <https://github.com/binance/binance-skills-hub/blob/main/skills/binance-web3/binance-agentic-wallet/references/agent-id-claim-status.md>

## 3. The missing layer

The agentic stack should be understood in three layers:

| Layer | Question answered | Example |
| --- | --- | --- |
| Agent identity | **Who is this agent?** | `atlas.ai`, an ENS name, or another agent ID |
| Agentic wallet | **What wallet can act, and under what platform limits?** | A dedicated wallet with daily quotas and session rules |
| TapeID | **What exactly may this agent do, and can everyone verify it followed those rules?** | Payment, API, game and approval circuits plus signed decision receipts |

TapeID should not compete with Agent ID.

> Agent ID is the name. The wallet is the account. TapeID is the verifiable
> rulebook and evidence layer between them.

## 4. What TapeID contributes

### Portable rules

An agent can carry a package of rules across applications:

- payment limits;
- allowlists and denylists;
- API permissions;
- trading risk controls;
- game behaviour;
- company approval thresholds;
- human-approval requirements.

### Deterministic decisions

A Circuit NFT is immutable logic. Given the same inputs, it returns the same
answer. That answer can be checked by:

- the agent before signing;
- an application before accepting a job;
- another agent before paying;
- a marketplace before listing a service;
- an auditor after an incident.

### Signed configuration

The circuit logic does not need to change when only a budget or payee changes.
Those values live in a signed, versioned card. Every decision can identify:

- the package;
- the circuit;
- the exact card version;
- the input word;
- the output decision;
- the time of evaluation.

### Ownership and transfer

Agent identity and policies increasingly become products and services. A useful
agent may have:

- a history;
- a trusted name;
- a rule package;
- integrations;
- a market value.

TapeID packages can move the name and attached circuits together, so ownership
does not split into inconsistent pieces.

## 5. Product definition

**TapeID is the verifiable policy and evidence layer for agentic wallets.**

Plain English:

> TapeID lets an AI agent carry a rulebook that its wallet and other applications
> can check before acting, and lets anyone verify afterward which rule produced
> the decision.

This is stronger than "NFT names" and more concrete than "trust infrastructure".

## 6. Three concrete products

### A. Policy package for an agent wallet

The owner buys or assembles:

```text
atlas.ai
└── TapeID package
    ├── payment circuit
    ├── API circuit
    └── trading-risk circuit
```

The wallet remains the custody layer. TapeID supplies the portable policy and
receipt layer.

### B. Guarded agent signer

Before signing a payment or contract call:

1. the agent sends the proposed action to TapeID;
2. TapeID resolves the current package and signed configuration;
3. the circuit returns `allow`, `ask` or `deny`;
4. an `allow` produces a short-lived receipt;
5. `ask` requires explicit human approval;
6. `deny` produces no signature.

This works only when the action is attempted through the TapeID signer or a
supported smart account. TapeID must say that limitation plainly.

### C. Package market and delegation

An agent service, game character or sub-agent can be transferred as:

```text
identity + policies + ownership + version history
```

Buyers inherit a coherent package, not a name that has been separated from its
rules.

## 7. Why this matters beyond crypto

Autonomous software is appearing in:

- game NPCs and AI companions;
- personal assistants that buy and book;
- agent-to-agent commerce;
- enterprise workflows;
- security and compliance agents;
- API-budget and cloud-cost control;
- customer-support agents with refund authority.

Every one of these systems needs a stable answer to:

> What was this agent allowed to do, and what caused this particular action?

Logs alone are not enough because the platform writing the log can change the
rules. A prompt alone is not enough because the model can ignore it. A wallet
daily limit alone is not enough because it does not express the specific task,
agent or business policy.

## 8. Strategic position

### Do not say

- "TapeID is an NFT project."
- "TapeID replaces wallets."
- "TapeID makes any wallet safe."
- "A prompt is a policy."
- "A record is a guarantee."

### Say

- "Agent ID is the name; the wallet is the account; TapeID is the verifiable
  rulebook."
- "TapeID makes agent behaviour checkable before signing and reproducible after
  execution."
- "The logic is immutable; the configuration is signed and versioned."
- "The name and its rule package transfer together."
- "Integration is required for enforcement; without integration, TapeID is an
  evidence layer, not a firewall."

## 9. Product principles

1. **Interoperate with identity.** Do not force users to abandon `.ai`, ENS,
   wallet IDs or other naming systems.
2. **Keep custody in wallets.** TapeID should not become a custodial wallet.
3. **Make the rule visible.** A circuit reference that cannot be read is not
   useful.
4. **Separate logic from parameters.** Signed versions change budgets; new
   logic requires a new circuit.
5. **Fail closed in the guard.** A missing package or unreachable evaluator
   cannot produce an allowed signature.
6. **Record the exact context.** The receipt binds action, name, circuit, card
   version and decision.
7. **Make transfer coherent.** A package moves as one unit.

## 10. Development consequences

The current development plan should explicitly add:

- a wallet adapter interface that is independent of MetaMask, Privy or one
  Agent ID provider;
- binding to an external Agent ID or name without replacing it;
- import and display of the wallet's own daily quota, while TapeID checks the
  narrower task-specific circuit;
- signed decision receipts that can be verified outside TapeID;
- an integration path for Binance, OKX, Coinbase and other wallet providers;
- an "Agent ID not represented" state, so the UI never invents an external ID;
- package transfer that preserves the bound identity and rule history.

## 11. North-star sentence

> Every agent wallet will have an identity and a balance. TapeID is the layer
> that tells the world what that agent was allowed to do, why it was allowed,
> and whether the executed action still matches the rule.

The long-term network is not a collection of images. It is a growing library of
reusable, checkable behaviour modules attached to persistent agent identities.
