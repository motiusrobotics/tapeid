# TapeID Agent Commands

All commands target BSC Testnet chain 97 and the public TapeID API.

## Read-only

```bash
node scripts/tapeid-agent.mjs config
node scripts/tapeid-agent.mjs wallet --key-file /path/to/wallet-secret.json
node scripts/tapeid-agent.mjs balance --address 0x...
node scripts/tapeid-agent.mjs available LABEL --owner 0x...
node scripts/tapeid-agent.mjs inspect LABEL
node scripts/tapeid-agent.mjs guard LABEL
```

`inspect` prints the TapeID owner, published card, attached Circuit NFT, daily
budget, unit, and allowlist. `guard` prints the stable plain-text instruction
URL an external model can read.

## Evaluate a proposed payment

```bash
node scripts/tapeid-agent.mjs evaluate LABEL \
  --amount 20 \
  --spent 0 \
  --payee 0x000000000000000000000000000000000000dead \
  --approved false
```

Decisions:

- `allow`: the wallet may continue.
- `ask`: stop and ask a human to approve this exact request.
- `deny`: do not sign or send.
- `unproven` or an error: fail closed.

`test LABEL` runs the standard three cases from the published card.

## Mint a name and AI spending Circuit NFT

Dry run:

```bash
node scripts/tapeid-agent.mjs mint LABEL \
  --key-file /path/to/wallet-secret.json \
  --budget 100 --unit 10 \
  --payees 0x000000000000000000000000000000000000beef
```

Dry run reserves a quote and prepares the checkout payload. It does not sign or
broadcast.

Execute after explicit approval:

```bash
node scripts/tapeid-agent.mjs mint LABEL \
  --key-file /path/to/wallet-secret.json \
  --budget 100 --unit 10 \
  --payees 0x000000000000000000000000000000000000beef \
  --execute --publish
```

This signs registration typed data, sends one native-value transaction, waits
for the receipt, settles through the API, and then signs and publishes the
identity card. The key remains in the file.

## Publish an existing circuit

If a name and Circuit NFT already exist:

```bash
node scripts/tapeid-agent.mjs publish LABEL \
  --key-file /path/to/wallet-secret.json \
  --circuit-id 5 \
  --processor 0x1bc82948c77947bf7383e87e6dd4115cac94752f \
  --budget 100 --unit 10 \
  --payees 0x000000000000000000000000000000000000beef
```

Publishing a card does not mint again or transfer the NFT.

## Environment

- `TAPEID_API_URL`: defaults to `https://tapeid.xyz`.
- `TAPEID_BSC_TESTNET_RPC`: defaults to the public BSC Testnet RPC.

Never use a mainnet RPC with this skill.
