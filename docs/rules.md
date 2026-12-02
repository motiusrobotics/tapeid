# Rule certificates

A rule certificate is a spending rule for a name's agent, taped out as a NAND
circuit on TapeOut (BNB Chain) and linked from the name card.

## The rule

> Anything over what is left of today's budget is refused; a payee on the
> owner's list or a person's approval lets a payment through; anything else is
> put to a person.

| Input | Bits | Meaning |
| --- | --- | --- |
| `amount` | 4 | payment size in steps, rounded up; 15 = 15 or more |
| `left_today` | 4 | budget left today in steps, rounded down |
| `payee_known` | 1 | the payee is on the owner's list |
| `human_ok` | 1 | a person approved it (always 0 when replaying chain data) |

Outputs: `allow`, `ask_human`. Neither set means refused.

The circuit is the `agent-spend` template of the TapeForge compiler: 45 gates,
depth 18, proven on all 1,024 inputs. Every certificate uses **the same bytes**;
checking one is a byte comparison plus a few free `eval` reads.

## The card field

```json
"tapeid": {
  "rules": {
    "template": "agent-spend",
    "chainId": 56,
    "processor": "0x…",
    "circuitId": "7",
    "unitUsd": 10,
    "dailyBudgetUsd": 100,
    "payees": ["0x…"]
  }
}
```

`unitUsd` is 1, 10 or 100; `dailyBudgetUsd` is at most 14 steps so the 4-bit
inputs count it exactly. The field is always public, whatever the card's
visibility map says.

## Getting one

1. `/rules` on the site (or the `prepare_rules_certificate` MCP tool).
2. The owner's wallet signs two transactions: buy the missing NAND on the
   TapeID processor, then `tapeout`. The circuit NFT goes to that wallet.
3. The circuit id is read from the tape-out receipt and the certificate is
   published on the card (one signature, as for any card change).

## Genesis offer

Each rule certificate is worth one free four-character name (`apex.tape`), for
the first 1,000 certificates. At claim time the API checks the circuit on
chain (TapeID processor, spending-guard bytes, sampled answers, NFT held by the
claiming wallet) and records the spend per circuit, so a certificate is worth
one name ever. The wallet keeps its ordinary free long name. Three-character
names stay paid; one and two characters stay with the project.

On the site: `/rules` → after the tape-out, "Claim your free 4-letter name"
(`/claim?certificate=<circuit id>`). Over MCP: `submit_registration` with
`certificateCircuitId`. Config: `pricing.certificateBonus`.

## The record

`GET /v1/rules/:name` (MCP: `check_rules`):

- checks the certificate: stored bytes equal the spending circuit, 64 sampled
  `eval` answers match, the circuit NFT belongs to the name's owner;
- replays the bound payment address's outgoing USDT/USDC transfers in time
  order. Each becomes one input word; budgets reset at 00:00 UTC and every
  transfer counts towards the day;
- answers with each transfer's verdict: within the rule, should have asked,
  over budget.

## What it is not

It is a public promise and an after-the-fact record. It does not stop a payment
before it is sent; blocking would need the wallet or a contract to ask the
circuit before signing, which is a later version.
