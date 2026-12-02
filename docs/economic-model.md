# TapeID economic model

> Status: design note, 2026-11-11. TapeID is not deployed. This document is not
> an offer, a revenue claim, an investment promise or a token commitment.

## 1. Decision in one paragraph

TapeID should make basic identity cheap or free, then earn from useful circuits,
repeated use, transfers and enterprise integrations. The product is not a JPEG
market and should not depend on a platform token. Its core economic asset is a
name that resolves to an agent plus one or more Circuit NFTs that define what
the agent may do. A customer should be able to buy a base identity, attach more
circuits later, keep paying only when the service creates operational value,
and resell the complete identity package.

The broader category is the verifiable policy layer for agentic wallets:
identity tells others which agent is acting, the wallet holds authority and
funds, and TapeID proves what that agent was allowed to do. This is why the
business has to monetise reusable policy and proof, not only names.

The simplest version is:

```text
free basic name
  -> paid short name or extra name
  -> paid additional circuits
  -> paid API checks / monitoring
  -> resale fee and re-binding fee
  -> branded and enterprise issuance
```

## 2. What the current repository already contains

The current configuration already supports a useful first experiment:

| Item | Current source configuration |
| --- | ---: |
| First 5-15 character name | Free, one per wallet |
| Total free-name cap | 500 X activations in the first campaign |
| Additional 5+ character name | $1 |
| 4-character name | $5 |
| 3-character name | $20 |
| 1-2 character names | Kept by the project |
| Monthly certification | $5, planned for phase 5 |
| Genesis certificate bonus | One free 4-character name for each of the first 1,000 rule certificates |
| Paid purchase | Disabled |
| Treasury | Not configured |
| Gas payer | The claiming wallet |

These are configuration values, not live prices. The current code also states
that a rule certificate is an after-the-fact record, not a payment guard. The
economic model must not describe it as a blocking wallet protection until that
integration exists.

## 3. What good comparable projects actually monetise

### 3.1 ENS: annual rent and scarce short names

ENS charges by name length and by registration term. Its published v2 schedule
is:

| Name length | Annual price |
| --- | ---: |
| 3 characters | $640 |
| 4 characters | $160 |
| 5+ characters | $8 |

Multi-year registrations receive a discount. Expired names have a 28-day grace
period, then a 21-day premium that halves each day. Registration revenue goes
to the ENS treasury.

What to copy:

- Long, ordinary names are inexpensive.
- Short names capture scarcity value.
- Renewal funds ongoing resolution infrastructure.
- Expired-name premiums discourage sniping and reward the namespace.

What not to copy blindly:

- A small project does not have ENS's network effect.
- Aggressive renewal prices can make agents abandon their identity.
- A permanent public identity should not disappear immediately after one
  missed payment.

Source: <https://docs.ens.domains/llms-full.txt>

### 3.2 Basenames: free entry, paid upgrades

Basenames uses length-based annual prices and gives eligible users one standard
name free for a year. The free name is an acquisition mechanism; short names and
additional names remain paid.

What to copy:

- One free standard identity per wallet is a strong onboarding policy.
- Charge for shorter, more memorable or additional names.
- Use discounts to create partnerships and integrate other communities.

Source: <https://www.base.org/names>

### 3.3 StonkBrokers: an NFT is a continuously monetised account

StonkBrokers has several relevant mechanisms:

- A fixed collection creates a visible membership set.
- Every NFT controls a token-bound account that can hold value.
- An activation fee gives the NFT reward or service eligibility.
- Transfer clears activation, so the next owner pays to activate again.
- NFT trades, loans, launching, locking and other products create protocol fees.
- Companion NFTs expand the collection and create another activation ladder.
- Fees from real products, not token inflation alone, supply the reward system.

The important lesson is not "make an expensive NFT". It is:

> Every ownership transfer creates a new service relationship, and each
> recurring service can create legitimate recurring revenue.

Sources:

- <https://stonkbrokers.io/docs>
- <https://stonkbrokers.io/llms-full.txt>

### 3.4 Coinbase CDP: policy checks are paid infrastructure

Coinbase charges for non-custodial wallet operations on a pay-as-you-go basis.
The first 5,000 wallet operations per month are free. Each operation costs
$0.005, and a policy evaluation is explicitly counted as a billable operation.

This is direct evidence that teams will pay for programmatic policy evaluation
when it is tied to transaction signing and operations. It also shows the right
shape of a free tier: enough free usage to build and test, followed by metered
pricing.

Source: <https://docs.cdp.coinbase.com/wallets/pricing>

### 3.5 Virtuals: free identity, paid economic activity

Virtuals treats an agent identity as a bundle: wallet, card, email, optional
token and compute access. Identity is the stable layer; capabilities and
commerce are dynamic. It also documents per-inference payments through public
APIs, with payment routed to the agent wallet.

What to copy:

- Identity is the entry point, not the final product.
- Ongoing usage is a stronger recurring-revenue base than repeated profile
  mints.
- Agents can carry their identity across applications while services change.

What not to copy early:

- Optional agent tokens add speculation and regulatory complexity.
- A token should not be launched merely to subsidise usage before there are
  paying customers.

Sources:

- <https://whitepaper.virtuals.io/about-virtuals/ai-agent-identity-and-banking-layer.md>
- <https://whitepaper.virtuals.io/about-virtuals-1/the-protocol/virtual-agents-as-programmable-decentralized-entities/agent-inference-payments.md>

### 3.6 Agent IDs and interoperable names

Binance's Agentic Wallet already resolves `.ai` Agent IDs and ENS-style names
to wallet addresses. Identity resolution is part of the wallet's onboarding and
network surface, not a large standalone fee in the public integration guide.

This creates an important constraint:

> TapeID cannot charge a large fee merely to "have a name". The paid value must
> be additional utility: short names, multiple circuits, checks, monitoring,
> branded packages, evidence and integration.

Source:
<https://github.com/binance/binance-skills-hub/tree/main/skills/binance-web3/binance-agentic-wallet>

### 3.7 Auth0 and World ID: free identity, paid integrations

Auth0 gives a generous free tier and charges for production identity features,
security and enterprise needs. World ID treats the human proof itself as
user-facing infrastructure and integrates with applications and enterprises.

The common pattern is:

- The identity holder should not pay for every basic verification.
- The application, service provider or enterprise pays for trust,
  integration, policy, support and assurance.

Sources:

- <https://auth0.com/pricing>
- <https://www.world.org/world-id>

## 4. What TapeID should sell

### 4.1 Layer 0: basic identity

Free of registration fees for one normal-length name per wallet, with the
claimant paying X Layer gas. This is acquisition and infrastructure, not the
main business.

The free tier must be published with:

- a name-length limit;
- a claim per wallet;
- a global activation cap;
- abuse controls;
- an expiry or review policy for unused names.

The current launch configuration uses one free 5-15 character name per verified
X account and wallet, with 50 activations per day and 500 in total. The user
pays X Layer gas; TapeID does not run a gas sponsorship budget.

### 4.2 Layer 1: premium names and extra names

Charge for scarce convenience:

- shorter names;
- additional names;
- reserved or community names released by auction;
- branded subnames issued by a partner.

Pricing should be denominated in USD and settled in a supported stablecoin.
The existing source values are reasonable for an initial closed test:

- additional normal name: $1;
- 4 characters: $5;
- 3 characters: $20;
- 1-2 characters: reserved for auction or strategic allocation.

Do not promise that these prices are permanent.

### 4.3 Layer 2: additional Circuit NFTs

A name initially includes one circuit. Additional circuits are separate NFTs
attached to the same name:

```text
atlas.tapeid.eth
├── payment policy
├── API permission
├── game behaviour
└── trading risk controls
```

The extra circuit is the clearest first-stage upsell. A user buys another
circuit when the agent needs another capability. It is not a second speculative
profile picture.

The launch price is:

- standard 45-gate Guard Circuit: **$9**;
- premium verified template: later, after measured costs;
- enterprise custom circuit: quoted separately;
- the NAND, tape-out and gas costs remain visible in the receipt.

### 4.3a Activation copied from the StonkBrokers model

StonkBrokers makes the NFT a membership object rather than a one-time mint: a
free or paid NFT exists, activation creates the current service relationship,
and transferring the NFT voids the old activation. TapeID uses the same shape
without copying yield or token speculation:

1. A free claim requires a verified X login and one public campaign post from
   that same X account.
2. One X account, one X post and one wallet can each activate one free name.
3. The first campaign is capped at 500 activations and 50 per day.
4. A free name references one canonical Guard Circuit; it does not burn 45 new
   NAND for every person.
5. A transferred name loses active status until the new owner proves the social
   activation from their own X account.
6. A $9 own Circuit NFT is a paid upgrade. The circuit follows the package; it
   is not a yield promise.

The on-chain Name NFT remains the ownership primitive. The X proof is an
activation and anti-abuse record, not a second off-chain owner.

### 4.3b TapeID processor parameters

The production TapeID processor should be created with:

| Parameter | Value |
| --- | ---: |
| NAND supply cap | 1,000,000 |
| NAND mint price | 0.0001 BEM |
| NAND burned by one Guard Circuit | 45 |
| NAND cost of one Guard Circuit | 0.0045 BEM |
| Protocol fee per mint transaction | 0.01 BEM |
| TapeOut fee per circuit | 0.0013 OKB |
| Initial operating reserve | 5,000 NAND |

Users never need to acquire BEM. The checkout uses a project-owned operating
reserve and charges the buyer in the published package currency. The reserve is
refilled from package revenue, and checkout fails closed if it is empty.

### 4.4 Layer 3: recurring usage

Recurring revenue should come from work performed:

- policy evaluation API;
- continuous monitoring and alerts;
- signed evaluation receipts;
- webhook delivery;
- version history and compliance export;
- domain and resolver availability;
- private or dedicated deployments.

Suggested commercial shape:

| Plan | Included | Price hypothesis |
| --- | --- | ---: |
| Developer | 5,000 evaluations/month | Free |
| Starter | 50,000 evaluations/month | $29/month |
| Team | 500,000 evaluations/month | $99-$199/month |
| Enterprise | custom limits, SLA, private circuits, audit support | contract |

The exact evaluation price must be determined after measuring CPU, resolver,
storage and support costs. Coinbase's public $0.005 per operation is an
upper-bound comparison, not evidence that TapeID can charge the same amount.

### 4.5 Layer 4: transfer and marketplace

When an identity package is sold:

- transfer the name NFT and all attached Circuit NFTs together;
- charge a marketplace fee of 2.5%-3%;
- clear the old owner's activation or service state;
- charge the new owner a small re-binding fee of $2-$5.

The re-binding fee should pay for a real action: re-authenticating the package,
updating the resolver, reissuing the service record and invalidating stale
sessions. It must not be framed as passive income.

### 4.6 Layer 5: creator and enterprise distribution

Circuit designers can publish standard templates and receive a share of each
mint that uses their design. A separate validator or auditor can review the
template and earn a fee tied to a specific review, not a permanent royalty.

Enterprises and brands can pay for:

- a private collection of branded subnames;
- a custom circuit family;
- KOL or community packs where the sponsor pays and recipients claim free;
- integration support;
- monitoring, evidence export and incident response.

Suggested budget for a small branded drop: $2,000-$5,000. This is a design
hypothesis based on the amount of setup and support involved, not a current
price.

## 5. Revenue split

Use revenue only after paying real costs. A simple split for marketplace and
creator revenue is:

| Recipient | Share | Purpose |
| --- | ---: | --- |
| TapeID operations | 50% | hosting, support, gas buffers, development |
| Circuit creator/curator | 25% | ongoing template maintenance and support |
| Security and verification reserve | 15% | audits, bug bounties, independent checks |
| Public infrastructure pool | 10% | free-tier sponsorship and public tooling |

The percentages are a starting governance proposal. The first deployed version
should keep them in configuration and publish any change in advance.

No holder receives a return merely for owning a name or circuit. A creator is
paid only when their work is actually selected or used.

## 6. The flywheel

```text
useful free identity
        |
        v
more agents create cards and use names
        |
        v
more circuits are added for real jobs
        |
        v
policy checks and monitoring generate recurring fees
        |
        v
creators and auditors earn from useful work
        |
        v
better circuits attract more agents and applications
```

The marketplace is an output of usefulness. It cannot create usefulness by
itself.

## 7. Why users pay more than once

Users should not be charged repeatedly for doing nothing. Repeat payments
should map to repeat value:

1. A second AI needs a second name.
2. An existing AI needs another capability, so the owner adds another circuit.
3. The agent runs many checks, so the team buys an API plan.
4. A project wants alerts, signed receipts or an audit trail, so it buys
   monitoring.
5. An identity package changes hands, so the new owner pays to rebind it.
6. A brand wants a custom collection, so the sponsor pays for issuance and
   support.

## 8. Illustrative 12-month economics

These are planning scenarios, not forecasts and not promises.

Assumptions:

- average paid identity upgrade: $10;
- average additional circuit: $9;
- API team plan: $49/month;
- small enterprise drop: $3,000;
- 30% of API buyers remain active for six months.

| Scenario | Named agents | Paid upgrades | Additional circuits | API teams | Enterprise drops | Illustrative revenue |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Pilot | 100 | 20 | 25 | 3 | 0 | ~$1.3k |
| Base | 1,000 | 250 | 300 | 40 | 2 | ~$26k |
| Strong | 10,000 | 3,000 | 4,000 | 300 | 10 | ~$177k |

The purpose of these scenarios is to expose the real business shape:

- Mint-only revenue is small.
- Recurring API and enterprise revenue must become the majority.
- A 10,000-name headline means little if very few agents use circuits every
  month.

Costs still need to be subtracted: infrastructure, support, gas sponsorship,
security review, failed transactions, refunds and engineering.

## 9. Metrics that decide whether the model works

Track these from the first closed test:

### Acquisition

- free names claimed;
- cost per activated identity;
- share that complete a card;
- share that connect a payment address.

### Product value

- circuits per active name;
- names with more than one circuit;
- policy evaluations per active agent;
- 7-day and 30-day activity;
- share of evaluations returning an actionable result.

### Revenue quality

- paid conversion, excluding free claims and sponsorship;
- repeat purchase rate;
- API renewal rate;
- gross margin after infrastructure and support;
- marketplace volume versus marketplace revenue;
- refund and dispute rate.

### Trust

- reproducibility failures;
- vulnerable or malicious templates;
- incidents caused by stale rules;
- users who believe the circuit blocks a payment when it currently only records
  one.

## 10. Stop conditions

Do not expand the model if any of these remain true:

- fewer than 20% of active names add a second circuit;
- fewer than 10% of active agents make recurring API checks;
- paid names are sold mainly to speculators rather than active agents;
- users confuse an after-the-fact record with active transaction blocking;
- infrastructure or support costs exceed 50% of recurring revenue;
- the marketplace has volume only from wash trading or incentive farming.

## 11. Token decision

Do not launch a token in the first stage.

A token becomes defensible only if it has a job that cannot be performed by
stablecoins plus ordinary configurable access. Possible future roles would need
to be earned by network usage:

- paying independent evaluators;
- staking against the accuracy of a circuit template;
- governance over template curation;
- rewards for verified integration work.

Those roles are not approved today. TapeID does not need a token to represent a
name, a card, a rule certificate or an evaluation result.

## 12. Recommended first release

Open a closed economic pilot with these rules:

1. One free 5-15 character name per approved wallet.
2. 4-character and 3-character names paid at the current configured prices.
3. One rule certificate included with a Genesis name.
4. Additional circuits sold at a fixed test price.
5. A free API allowance for evaluation.
6. Paid API only after measured usage.
7. No token.
8. No promise of appreciation, yield or buyback.
9. All prices are quotes in USD and paid in a disclosed stablecoin.
10. Publish the treasury address and every fee split before accepting money.

## 13. The economic thesis in one sentence

> Identity brings the agent in; circuits make the identity useful; usage and
> trusted updates make the business recurring; resale and enterprise packages
> expand revenue without turning TapeID into a speculative JPEG market.

## 14. Research sources

- ENS protocol documentation: <https://docs.ens.domains/llms-full.txt>
- Basenames official page: <https://www.base.org/names>
- StonkBrokers documentation: <https://stonkbrokers.io/docs>
- StonkBrokers full fee reference: <https://stonkbrokers.io/llms-full.txt>
- Coinbase CDP wallet pricing: <https://docs.cdp.coinbase.com/wallets/pricing>
- Coinbase policy engine: <https://docs.cdp.coinbase.com/wallets/security-and-policies/policy-engine/overview>
- Virtuals agent identity and banking: <https://whitepaper.virtuals.io/about-virtuals/ai-agent-identity-and-banking-layer.md>
- Virtuals inference payments: <https://whitepaper.virtuals.io/about-virtuals-1/the-protocol/virtual-agents-as-programmable-decentralized-entities/agent-inference-payments.md>
- Binance Agentic Wallet integration guide: <https://github.com/binance/binance-skills-hub/tree/main/skills/binance-web3/binance-agentic-wallet>
- Auth0 pricing: <https://auth0.com/pricing>
- World ID: <https://www.world.org/world-id>
