# Security

## Reporting

Use GitHub's private vulnerability reporting on this repository
(**Security → Report a vulnerability**). That keeps the report private until
there is a fix, and it works without an email address.

Please include what you did, what you expected, what happened, and any
transaction hashes or endpoints involved. We will say what we found rather than
acknowledging receipt and going quiet.

## Scope

In scope:

- `contracts/` — the registrar we wrote, and the deployment and verification
  scripts
- the CCIP-Read gateway and its signature scheme
- the API, the MCP server, and the agent signer (`apps/`)

There are no production endpoints: TapeID is not deployed, so findings about a
live service do not apply yet.

Out of scope here (report upstream): viem, Hono, the MCP SDK, Durin's contracts,
and ENS itself.

## What we already know is weak

A report that repeats these is not a finding — it is a known limitation of the
design, published on purpose. Each one must be resolved before any deployment.
The trust page source (`apps/web/app/trust/`) carries the same list.

1. **The registry admin is a single key in the contract design.** It can add
   itself as a registrar, and a registrar can rewrite any name's records. A
   deployment must move that permission to a multisig before launch;
   `docs/decisions.md` records the state.
2. **One machine.** The design puts the gateway, API, MCP and site on a single
   host. If it is down, names do not resolve (they are not wrong, just
   unavailable). A deployment needs redundancy or must accept this.
3. **The resolver trusts the gateway's signer.** That key can produce a wrong
   answer within the response TTL. Rotation is a contract call; the allow list
   is pinned to the resolver address.
4. **The agent signer holds a key** so an agent does not have to. Its policy is
   narrow (our registrar, our chain, one hour, 32-byte card hashes) and the key
   holds nothing, but a leaked bearer token lets someone spend signatures.
5. **Names are not frozen.** The contract has no burn and no admin transfer, and
   the operator can still rewrite records via (1).

## What would be most valuable to find

Anything that makes a name resolve to an address its owner did not register, or
that lets someone take a name without the owner's signature. Both would break the
one promise this project makes.

## Money

Nothing here custodies funds. Deposits, escrow and staking described in the
project's design documents are **not implemented**; a report about them is a
report about a plan.
