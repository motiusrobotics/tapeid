import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { TapeidConfig } from '@tapeid/core';
import {
  checkName,
  checkPassport,
  prepareCard,
  preparePaymentAddress,
  preparePurchase,
  prepareRegistration,
  submitCard,
  submitPaymentAddress,
  submitPurchase,
  submitRegistration,
  draftCard,
  getProfile,
  getStatus,
  render,
  requestName,
  getRulesCircuit,
  prepareRulesCertificate,
  checkRules,
  getPackageTemplates,
  getPackage,
  evaluatePackage,
  interpretPackage,
  type TapeidApi,
} from './tools.js';

// Development tools. Their descriptions are part of the safety design: no
// result from an explicitly local stack may be presented as a public deployment.
export function createServer(api: TapeidApi, config: TapeidConfig): McpServer {
  const server = new McpServer({
    name: config.brand.productName.toLowerCase() + '-names',
    version: '0.1.0',
  });

  const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] });

  server.registerTool(
    'check_name',
    {
      title: 'Check whether a name is available',
      description:
        'Check whether a name can be registered, whether it breaks any rule, and get up to three alternatives if it cannot. Read only: this never registers anything.',
      inputSchema: {
        name: z.string().describe('The name to check, with or without the root suffix.'),
      },
    },
    async ({ name }) => text(render(await checkName(api, { name }))),
  );

  server.registerTool(
    'get_package_templates',
    {
      title: 'List circuits that can join an identity package',
      description:
        'Returns the exact inputs, outputs, gate counts and test price of each selectable circuit. Read only.',
      inputSchema: {},
    },
    async () => text(render(await getPackageTemplates(api))),
  );

  server.registerTool(
    'get_identity_package',
    {
      title: 'Read a name\u2019s identity package',
      description:
        'Returns every circuit attached to a name, its role, template, chain, processor and active state. Read only.',
      inputSchema: { name: z.string().describe('TapeID label.') },
    },
    async ({ name }) => text(render(await getPackage(api, { name }))),
  );

  server.registerTool(
    'evaluate_package_action',
    {
      title: 'Ask an identity package what it would decide',
      description:
        'Evaluates active circuits for a proposed action. For a payment rule, supply amountUsd, spentTodayUsd, payee and humanApproved. This returns allow, ask, deny or unproven plus a receipt hash; it does not send a transaction.',
      inputSchema: {
        name: z.string().describe('TapeID label.'),
        role: z.string().optional().describe('Only evaluate one package role, such as payment.'),
        payment: z
          .object({
            amountUsd: z.number().nonnegative(),
            spentTodayUsd: z.number().nonnegative(),
            payee: z.string(),
            humanApproved: z.boolean().optional(),
          })
          .optional(),
        inputs: z.record(z.string(), z.number()).optional().describe('Raw circuit inputs for non-payment templates.'),
      },
    },
    async (args) => text(render(await evaluatePackage(api, args))),
  );

  server.registerTool(
    'preview_rule_change',
    {
      title: 'Preview a one-sentence rule change',
      description:
        'Turns a bounded instruction such as a new daily budget or payee into a reviewable diff. It never publishes the change; the owner must still sign a new card version.',
      inputSchema: {
        name: z.string().describe('TapeID label.'),
        instruction: z.string().describe('One sentence describing the intended change.'),
      },
    },
    async (args) => text(render(await interpretPackage(api, args))),
  );

  server.registerTool(
    'request_name',
    {
      title: 'Request a name for the owner to confirm',
      description:
        'Start a registration and get a confirmation link. IMPORTANT: registering needs the owner to confirm. Hand the returned link to the owner; the name is NOT issued until they open it and sign. The link expires. Use this when you have no wallet of your own — if you do have one, prepare_registration lets you sign for yourself instead.',
      inputSchema: {
        name: z.string().describe('The name the owner wants.'),
        ownerEmail: z.string().optional().describe('Owner email, when the owner has no wallet.'),
        ownerAddress: z.string().optional().describe('Owner wallet address, when they have one.'),
        host: z.string().optional().describe('Which AI host is asking, e.g. claude.'),
      },
    },
    async (args) => text(render(await requestName(api, args, config))),
  );

  server.registerTool(
    'get_status',
    {
      title: 'Check a registration request',
      description:
        'Look up whether a registration request is still waiting, has been confirmed, or has expired. Read only.',
      inputSchema: {
        requestId: z.string().describe('The requestId returned by request_name.'),
      },
    },
    async ({ requestId }) => text(render(await getStatus(api, { requestId }, config))),
  );

  server.registerTool(
    'draft_card',
    {
      title: 'Draft an ERC-8004 card',
      description:
        'Turn what you learned in the conversation into an ERC-8004 agent card draft. Returns a validated draft with a content hash. It is NOT published: the owner signs on the name page before any of it becomes public, and everything except the name and address is private by default.',
      inputSchema: {
        name: z.string().describe('The name the card belongs to.'),
        description: z.string().describe('What this AI does, in the owner voice.'),
        image: z.string().optional().describe('Avatar URL or ipfs:// CID.'),
        contact: z.string().optional().describe('Contact email, optional.'),
        host: z.string().optional().describe('Which AI platform runs it.'),
        payoutAddress: z.string().optional().describe('Where it receives payment.'),
        owner: z.string().optional().describe('The human behind it.'),
        services: z
          .array(
            z.object({
              name: z.string(),
              endpoint: z.string(),
              version: z.string().optional(),
              skills: z.array(z.string()).optional(),
              domains: z.array(z.string()).optional(),
            }),
          )
          .optional()
          .describe('Where other agents can reach it: MCP, A2A, web, email, ENS, DID.'),
        supportedTrust: z.array(z.string()).optional(),
      },
    },
    async (args) => text(render(await draftCard(args, config))),
  );

  server.registerTool(
    'prepare_registration',
    {
      title: 'Prepare a registration for an agent that signs for itself',
      description:
        'Development only, on an explicitly configured local chain, for an agent with its OWN wallet: returns the exact EIP-712 payload to sign, then hand the signature to submit_registration. No public registration, free-name offer, purchase or gas sponsorship exists. Use request_name when the owner must sign instead.',
      inputSchema: {
        name: z.string().describe('The name to register, with or without the root suffix.'),
        ownerAddress: z.string().describe('Your own wallet address, the one that will sign and own the name.'),
      },
    },
    async ({ name, ownerAddress }) => text(render(prepareRegistration({ name, ownerAddress }, config))),
  );

  server.registerTool(
    'submit_registration',
    {
      title: 'Submit a signature and receive the name',
      description:
        'Development only: submits the signature from prepare_registration to an explicitly configured local registrar. The API checks policy, invitations, quotas and sponsorship from local configuration. Never report the result as a public TapeID registration.',
      inputSchema: {
        label: z.string().describe('The label that was signed.'),
        owner: z.string().describe('The wallet address that signed.'),
        deadline: z.number().describe('The deadline from the prepared payload, in Unix seconds.'),
        signature: z.string().describe('The EIP-712 signature over the prepared payload.'),
        certificateCircuitId: z
          .string()
          .optional()
          .describe('Genesis offer: the id of a rule-certificate circuit this wallet holds; pays for one four-character name.'),
      },
    },
    async ({ label, owner, deadline, signature, certificateCircuitId }) =>
      text(render(await submitRegistration(api, { label, owner, deadline, signature, certificateCircuitId }, config))),
  );

  server.registerTool(
    'prepare_purchase',
    {
      title: 'Get a purchase quote and the payment to make',
      description:
        'Payment-path development tool. TapeID has no sale, treasury or configured payment token. Do not send funds: any transfer template returned by a synthetic test is not an offer or a safe payment instruction.',
      inputSchema: {
        name: z.string().describe('The name to buy, with or without the root suffix.'),
        ownerAddress: z.string().describe('Your wallet address: it pays, signs and owns the name.'),
      },
    },
    async ({ name, ownerAddress }) =>
      text(render(await preparePurchase(api, { name, ownerAddress }, config))),
  );

  server.registerTool(
    'submit_purchase',
    {
      title: 'Submit a paid purchase and receive the name',
      description:
        'Payment-path development tool. Never submit a real payment hash: TapeID has no sale, treasury or sponsorship. The API rejects purchases while purchase configuration is disabled.',
      inputSchema: {
        label: z.string().describe('The label that was signed.'),
        owner: z.string().describe('The wallet that paid and signed.'),
        deadline: z.number().describe('The deadline from the prepared payload, in Unix seconds.'),
        signature: z.string().describe('The EIP-712 signature over the prepared payload.'),
        quoteId: z.string().describe('The quote id from prepare_purchase.'),
        paymentTxHash: z.string().describe('The on-chain hash of your confirmed USDT transfer.'),
      },
    },
    async ({ label, owner, deadline, signature, quoteId, paymentTxHash }) =>
      text(
        render(await submitPurchase(api, { label, owner, deadline, signature, quoteId, paymentTxHash }, config)),
      ),
  );

  server.registerTool(
    'prepare_card',
    {
      title: 'Prepare a card for an agent that signs for itself',
      description:
        'Builds an ERC-8004 card for a name you own and returns the exact hash to sign. Use it when you hold the wallet: sign data.payloadToSign with personal_sign, then call submit_card. If you do not own the name, use draft_card and let the owner publish it on the name page instead.',
      inputSchema: {
        name: z.string().describe('The name the card belongs to.'),
        description: z.string().describe('What this AI does, in the owner voice.'),
        image: z.string().optional().describe('Avatar; a generated one is used when omitted.'),
        host: z.string().optional().describe('Which AI platform runs it.'),
        contact: z.string().optional().describe('Contact email, optional.'),
        payoutAddress: z.string().optional().describe('Where it receives payment.'),
        owner: z.string().optional().describe('The human behind it.'),
        supportedTrust: z.array(z.string()).optional().describe('Trust models you support.'),
      },
    },
    async (args) => text(render(prepareCard(args, config))),
  );

  server.registerTool(
    'submit_card',
    {
      title: 'Publish a card with your signature',
      description:
        'Second half of the self-signed card path: verifies your signature against the registry and writes the card on chain, with the project paying the gas. The card is then readable by anyone through get_profile.',
      inputSchema: {
        label: z.string().describe('The label the card belongs to.'),
        card: z.record(z.string(), z.unknown()).describe('The card object returned by prepare_card, unchanged.'),
        expiration: z.number().describe('The expiration from the prepared payload, in Unix seconds.'),
        signer: z.string().describe('The wallet that signed (the owner of the name).'),
        signature: z.string().describe('The personal_sign signature over payloadToSign.'),
      },
    },
    async ({ label, card, expiration, signer, signature }) =>
      text(render(await submitCard(api, { label, card, expiration, signer, signature }))),
  );

  server.registerTool(
    'get_profile',
    {
      title: 'Read a name and its public card',
      description:
        'Look up any name: who owns it and what the owner has chosen to publish. Fields the owner kept private are absent, and a missing card is reported as missing rather than guessed. Read only.',
      inputSchema: {
        name: z.string().describe('The name to look up.'),
      },
    },
    async ({ name }) => text(render(await getProfile(api, { name }))),
  );

  server.registerTool(
    'check_passport',
    {
      title: 'Read a name\u2019s payment passport',
      description:
        'Look up a name\u2019s payment stamps: how many qualifying stablecoin transfers (USDT or USDC on BNB Chain) the bound payment address has sent to other TapeID name owners since it was bound, total USD, counterparties and verifiable on-chain proofs. Free, public, read only. NOT a credit score: it proves payment activity, nothing else.',
      inputSchema: {
        name: z.string().describe('The name whose passport to read.'),
      },
    },
    async ({ name }) => text(render(await checkPassport(api, { name }))),
  );

  server.registerTool(
    'get_rules_circuit',
    {
      title: 'What a rule certificate is',
      description:
        'Describes the spending-guard circuit behind TapeID rule certificates: the rule in one sentence, its inputs and outputs, gate count (one NAND is burned per gate when it is taped out), and the TapeOut processor on BNB Chain with live prices. Read only.',
      inputSchema: {},
    },
    async () => text(render(await getRulesCircuit(api))),
  );

  server.registerTool(
    'prepare_rules_certificate',
    {
      title: 'Prepare a rule certificate for a name',
      description:
        'Checks the owner\u2019s spending terms (daily budget in USD, step size of 1, 10 or 100 USD, payees that may be paid without asking) and returns UNSIGNED transactions: buy the NAND the wallet is missing, then tape out the spending-guard circuit on BNB Chain. Also returns data.cardRules, the tapeid.rules value to publish on the card once the circuit id is known. Signs nothing and holds no keys; the owner\u2019s wallet signs. A certificate is a public promise plus an after-the-fact record; it does not block payments.',
      inputSchema: {
        name: z.string().describe('The name the certificate is for.'),
        wallet: z.string().describe('The wallet that will sign the tape-out; use the one that owns the name.'),
        dailyBudgetUsd: z.number().describe('Most the agent may send per UTC day, in USD (at most 14 steps).'),
        unitUsd: z.number().optional().describe('Step size in USD: 1, 10 (default) or 100.'),
        payees: z.array(z.string()).optional().describe('Addresses the agent may pay without asking a person.'),
      },
    },
    async (input) => text(render(await prepareRulesCertificate(api, input, config))),
  );

  server.registerTool(
    'check_rules',
    {
      title: 'Read a name\u2019s rule certificate and record',
      description:
        'Looks up a name\u2019s rule certificate, checks it on chain (circuit bytes, sampled answers, circuit owner) and replays the bound payment address\u2019s outgoing stablecoin transfers through the circuit: how many were within the rule, should have asked a person, or went over the daily budget. Free, public, read only. Not a credit score.',
      inputSchema: {
        name: z.string().describe('The name to look up.'),
      },
    },
    async ({ name }) => text(render(await checkRules(api, { name }))),
  );

  server.registerTool(
    'prepare_payment_address',
    {
      title: 'Prepare a payment-address binding for an agent that signs for itself',
      description:
        'Use this when you hold the wallet that owns the name. Binds a payment address to the name so that stablecoin transfers that address SENDS to other TapeID name owners count as its payment stamps. Returns data.payloadToSign: sign it with personal_sign (not EIP-712), then call submit_payment_address. An empty address unbinds. Only transfers after the binding count.',
      inputSchema: {
        name: z.string().describe('The name the binding belongs to, with or without the root suffix.'),
        address: z.string().describe('The wallet address the name\u2019s owner pays from; empty string to unbind.'),
      },
    },
    async ({ name, address }) => text(render(preparePaymentAddress({ name, address }, config))),
  );

  server.registerTool(
    'submit_payment_address',
    {
      title: 'Publish a payment-address binding with your signature',
      description:
        'Second half of the binding path: verifies the owner\u2019s signature, writes the tapeid.pay text record on chain (the project pays the gas) and starts counting transfers sent by the bound address from that moment. An empty address unbinds and the passport remembers it was bound. The signature is verified against the registry before anything is spent.',
      inputSchema: {
        label: z.string().describe('The label that was signed.'),
        address: z.string().describe('The bound payment address; empty string to unbind.'),
        signer: z.string().describe('The wallet that signed (the owner of the name).'),
        signature: z.string().describe('The personal_sign signature over payloadToSign.'),
        expiration: z.number().describe('The expiration from the prepared payload, in Unix seconds.'),
      },
    },
    async ({ label, address, signer, signature, expiration }) =>
      text(render(await submitPaymentAddress(api, { label, address, signer, signature, expiration }))),
  );

  return server;
}
