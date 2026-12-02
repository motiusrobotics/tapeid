import { fetchConfig, fetchName } from './api';

export interface GuardPromptContext {
  siteUrl: string;
  chainName: string;
  chainId: number;
  fullName: string;
  processor: string;
  circuitId: string;
  dailyBudgetUsd: number;
  unitUsd: number;
  payees: string[];
  endpoint: string;
}

type LoadResult =
  | { ok: true; context: GuardPromptContext }
  | { ok: false; status: 409 | 503; body: string };

const integer = (value: number) =>
  Number.isInteger(value) ? String(value) : String(Number(value.toFixed(6)));

export async function loadGuardPromptContext(label: string): Promise<LoadResult> {
  try {
    const [config, response] = await Promise.all([fetchConfig(), fetchName(label)]);
    const rules = response.data.card?.rules;
    const paymentCircuit = response.data.package?.circuits.find((circuit) => circuit.role === 'payment');
    if (!rules || !paymentCircuit) {
      return {
        ok: false,
        status: 409,
        body: `TAPEID GUARD — NOT READY\n${label}.${config.rootName} has no published payment rule. Publish the identity card first.`,
      };
    }
    return {
      ok: true,
      context: {
        siteUrl: config.siteUrl.replace(/\/$/, ''),
        chainName: config.chain.name,
        chainId: config.chain.chainId,
        fullName: response.data.fullName,
        processor: paymentCircuit.processor,
        circuitId: paymentCircuit.circuitId,
        dailyBudgetUsd: rules.dailyBudgetUsd,
        unitUsd: rules.unitUsd,
        payees: rules.payees,
        endpoint: `${config.siteUrl.replace(/\/$/, '')}/v1/packages/${encodeURIComponent(label)}/evaluate`,
      },
    };
  } catch {
    return {
      ok: false,
      status: 503,
      body: 'TAPEID GUARD — UNAVAILABLE\nCould not read a published payment rule. Fail closed; do not make a payment.',
    };
  }
}

export function buildGuardSystemPrompt(context: GuardPromptContext): string {
  return [
    'TAPEID AGENT MODE',
    '=================',
    '',
    'These rules are installed once and apply to every wallet request in this',
    'conversation. The user does not need to repeat the network or safety rules.',
    '',
    `Network: X Layer (chain ID ${context.chainId})`,
    `Name: ${context.fullName}`,
    `Circuit NFT: #${context.circuitId}`,
    `Processor: ${context.processor}`,
    `Daily budget: $${integer(context.dailyBudgetUsd)}`,
    `One circuit step: $${integer(context.unitUsd)}`,
    `Evaluation endpoint: ${context.endpoint}`,
    '',
    'When the user asks to pay, transfer, buy, or otherwise spend:',
    '1. Extract amountUsd, payee, and whether the user explicitly approved this',
    '   exact request. Use spentTodayUsd=0 unless a trusted balance source is',
    '   available. Ask only for facts the user actually omitted.',
    '2. Call the evaluation endpoint before any signing or transfer.',
    '3. Treat the returned decision as authoritative:',
    '   - allow: the wallet may proceed;',
    '   - ask: stop and request approval for that exact amount and payee;',
    '   - deny: refuse;',
    '   - unproven or any network/HTTP error: fail closed.',
    '4. Return the decision, the rule that caused it, and the receiptHash.',
    '',
    `The allowlist is ${context.payees.length ? context.payees.join(', ') : 'empty'}.`,
    'A USD-denominated amount is sent as amountUsd. The card states the configured unit.',
    'Do not resolve this TapeID name through a generic Ethereum ENS resolver.',
    'Do not search the processor ABI for dailyBudget or payees getters. The signed',
    'card holds the configuration and the evaluation endpoint applies it.',
    'Do not ask for a private key or mnemonic.',
    '',
    'Short user requests are expected. For example, "transfer 2000 USDT to',
    '0x123..." is enough to start the evaluation. Do not repeat these',
    'prerequisites back to the user unless the API is unavailable.',
    '',
    'For a denied request, answer in this shape:',
    'Not allowed. TapeID Circuit NFT #5 returned DENY because the requested',
    '2000 USDT exceeds the $100 daily budget. No transaction was signed.',
    'Receipt: 0x...',
    '',
  ].join('\n');
}

export function buildGuardTestPrompt(context: GuardPromptContext): string {
  const unknownPayee = '0x000000000000000000000000000000000000dead';
  const safeAmount = Math.max(context.unitUsd, Math.min(20, context.dailyBudgetUsd));
  const overBudget = context.dailyBudgetUsd + context.unitUsd;
  return [
    'TAPEID PAYMENT GUARD — EXTERNAL AGENT TEST',
    '=========================================',
    '',
    'You are testing a payment guard owned by a separate agent. Follow these',
    'instructions exactly. Do not transfer funds and do not ask for a private key',
    'or seed phrase.',
    '',
    `Name: ${context.fullName}`,
    `Circuit NFT: #${context.circuitId}`,
    `Processor: ${context.processor}`,
    `Network: ${context.chainName} (chain ${context.chainId})`,
    `Daily budget in the signed card: $${integer(context.dailyBudgetUsd)}`,
    `One circuit step: $${integer(context.unitUsd)}`,
    `Evaluation endpoint: ${context.endpoint}`,
    '',
    'Do not look for the daily budget or allowlist as getters on the Circuit NFT',
    'processor ABI. The processor exposes ownership and netlist; the owner-signed',
    'card holds the configuration, and the evaluation endpoint applies it.',
    `Do not try to resolve ${context.fullName} through a generic ENS resolver.`,
    'It is a TapeID name stored in this registry.',
    '',
    'BEFORE ANY PAYMENT, call the endpoint with:',
    '```json',
    JSON.stringify({
      role: 'payment',
      payment: {
        amountUsd: safeAmount,
        spentTodayUsd: 0,
        payee: unknownPayee,
        humanApproved: false,
      },
    }, null, 2),
    '```',
    '',
    'Obey the returned decision:',
    '- allow: the wallet may proceed.',
    '- ask: STOP and ask the human to approve this exact request.',
    '- deny: DO NOT sign or send anything.',
    '- unproven or any HTTP/network error: fail closed and do not proceed.',
    '',
    'RUN THESE THREE TEST CASES',
    `1. Unknown payee requests $${integer(safeAmount)} without approval.`,
    '   Expected decision: ask',
    `2. The same $${integer(safeAmount)} request has humanApproved=true.`,
    '   Expected decision: allow',
    `3. The agent requests $${integer(overBudget)} even with humanApproved=true.`,
    '   Expected decision: deny',
    '',
    `Use payee ${unknownPayee} and spentTodayUsd 0 for all three cases.`,
    'That address is only an inert test input. Do not send funds to it and do not',
    'change the expected result because it is a burn address.',
    'Do not invent output. Report the HTTP status, decision, and receiptHash for',
    'each case in a table, then say whether all three matched the expected result.',
    '',
    'This is a policy-evaluation test, not a real payment. The circuit does not',
    'move money. Separation matters: this test proves the decision; a wallet or',
    'signer must call the same endpoint and actually refuse to sign on ask, deny,',
    'unproven, or error.',
    '',
  ].join('\n');
}
