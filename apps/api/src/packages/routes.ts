import { randomUUID } from 'node:crypto';
import type { Context, Hono } from 'hono';
import {
  encodeAbiParameters,
  isAddress,
  keccak256,
  parseEther,
  stringToHex,
  zeroAddress,
  type Address,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  buildEip712Domain,
  canonicalJson,
  CARD_TEXT_KEY,
  checkLabel,
  namehash,
  packageFromCard,
  parseCardDataUri,
  toBaseUnits,
  type AgentCard,
  type RulesCertificate,
  type TapeIDPackage,
} from '@tapeid/core';
import {
  amountSteps,
  checkTemplateCircuit,
  evalWord,
  forge,
  leftSteps,
  pack,
  templateById,
  netlistBytes,
  unpack,
  verdictOf,
  type Template,
} from '@tapeid/circuit';
import type { PackageQuoteCircuit, TapeidDeps } from '../deps.js';
import { boom, toLabel, type ApiMeta } from '../http.js';

const PACKAGE_TEMPLATES: Array<{
  role: string;
  template: string;
  priceUsd: number;
  description: { en: string; zh: string };
}> = [
  {
    role: 'payment',
    template: 'agent-spend',
    priceUsd: 9,
    description: {
      en: 'Checks a proposed payment against the remaining daily budget and payee list.',
      zh: '按今天剩余额度和收款名单检查一笔付款。',
    },
  },
  {
    role: 'commerce',
    template: 'agent-escrow',
    priceUsd: 15,
    description: {
      en: 'Decides whether an AI job should wait, pay the worker, refund the client or freeze.',
      zh: '判断 AI 外包任务应等待、付款、退款还是冻结。',
    },
  },
  {
    role: 'access',
    template: 'airdrop',
    priceUsd: 9,
    description: {
      en: 'Checks eligibility and bonus conditions without exposing a scoring service.',
      zh: '检查空投资格和加成条件。',
    },
  },
  {
    role: 'game',
    template: 'predation',
    priceUsd: 9,
    description: {
      en: 'A deterministic game action rule for attacks, size, armour and grouping.',
      zh: '用于游戏攻击、体型、护甲和组队加成的确定性规则。',
    },
  },
  {
    role: 'treasury',
    template: 'treasury',
    priceUsd: 19,
    description: {
      en: 'Thresholds and signature counts for treasury and company approvals.',
      zh: '用于金库和公司审批的金额门槛与签字人数。',
    },
  },
];

const byTemplate = new Map(PACKAGE_TEMPLATES.map((entry) => [entry.template, entry]));
const LIVE_PACKAGE_TEMPLATES = new Set(['agent-spend']);

const PACKAGE_ORDER_TYPES = {
  PackageOrder: [
    { name: 'buyer', type: 'address' },
    { name: 'label', type: 'string' },
    { name: 'paymentToken', type: 'address' },
    { name: 'treasury', type: 'address' },
    { name: 'paymentAmount', type: 'uint256' },
    { name: 'circuitsHash', type: 'bytes32' },
    { name: 'deadline', type: 'uint256' },
  ],
} as const;

export interface PackageRouteContext {
  deps: TapeidDeps;
  meta: (verified: boolean) => ApiMeta;
  rateLimit: (c: Context, key: string, limitPerHour: number) => boolean;
}

function packageView(template: Template, priceUsd: number, role: string) {
  const forged = forge(template.spec, 'gates');
  return {
    role,
    template: template.id,
    category: template.category,
    title: template.title,
    sentence: template.sentence,
    priceUsd,
    inputs: template.spec.inputs,
    outputs: template.spec.outputs,
    gates: forged.stats.gates,
    depth: forged.stats.depth,
    cases: forged.stats.cases,
  };
}

async function packageForName(deps: TapeidDeps, label: string): Promise<{
  owner: string | null;
  card: AgentCard | null;
  package: TapeIDPackage | null;
  rules: RulesCertificate | null;
}> {
  const owner = await deps.chain.getOwner(label);
  if (!owner) return { owner: null, card: null, package: null, rules: null };
  const raw = await deps.chain.readText(label, CARD_TEXT_KEY);
  const card = raw ? parseCardDataUri(raw) : null;
  const signedPackage = card ? packageFromCard(card) : null;
  const canonical = deps.config.chains.tapeout;
  const activation = deps.xActivations
    ? await deps.xActivations.findByLabel(label).catch(() => null)
    : null;
  const activationActive =
    activation?.status === 'complete' &&
    activation.wallet.toLowerCase() === owner.toLowerCase();
  const fallback =
    !signedPackage && activationActive && canonical?.defaultCircuitId
      ? {
          name: `${label}.${deps.config.brand.rootName}`,
          version: 1,
          circuits: [
            {
              role: 'payment',
              template: 'agent-spend',
              chainId: canonical.chainId,
              processor: canonical.processor.toLowerCase(),
              circuitId: canonical.defaultCircuitId,
              active: true,
            },
          ],
        } satisfies TapeIDPackage
      : null;
  const rules =
    card?.tapeid?.rules ??
    (fallback && canonical?.defaultRules
      ? {
          template: 'agent-spend',
          chainId: canonical.chainId,
          processor: canonical.processor,
          circuitId: canonical.defaultCircuitId!,
          unitUsd: canonical.defaultRules.unitUsd,
          dailyBudgetUsd: canonical.defaultRules.dailyBudgetUsd,
          payees: canonical.defaultRules.payees,
        }
      : null);
  return { owner, card, package: signedPackage ?? fallback, rules };
}

function readJsonObject(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function registerPackageRoutes(app: Hono, ctx: PackageRouteContext): void {
  const { deps, meta } = ctx;
  const { config, chain, names } = deps;
  const quotes = deps.packageQuotes;
  const registerTypedDataDomain = config.chains.l2.registrar
    ? buildEip712Domain({
        productName: config.brand.productName,
        chainId: config.chains.l2.chainId,
        verifyingContract: config.chains.l2.registrar as Address,
      })
    : null;

  app.get('/v1/package-templates', (c) => {
    const templates = PACKAGE_TEMPLATES.flatMap((entry) => {
      if (!LIVE_PACKAGE_TEMPLATES.has(entry.template)) return [];
      const template = templateById(entry.template);
      return template ? [packageView(template, entry.priceUsd, entry.role)] : [];
    });
    c.header('Cache-Control', 'no-store');
    return c.json({
      summary: {
        zh: '可加入 TapeID 身份包的电路。',
        en: 'Circuits that can be added to a TapeID identity package.',
      },
      data: { templates },
      errors: [],
      meta: meta(false),
    });
  });

  app.post('/v1/packages/quote', async (c) => {
    if (!quotes) {
      return c.json(
        {
          summary: { zh: '身份包报价暂不可用。', en: 'Package quotes are not available.' },
          errors: [boom('NOT_ENABLED', 'package quote store is not configured', { zh: '身份包报价暂不可用。', en: 'Package quote store is not available.' })],
          meta: meta(false),
        },
        503,
      );
    }
    const body = readJsonObject(await c.req.json().catch(() => null));
    const rawLabel = typeof body?.label === 'string' ? body.label : '';
    const owner = typeof body?.owner === 'string' ? body.owner : '';
    const requested = Array.isArray(body?.templates) ? body.templates : [];
    if (!rawLabel || !isAddress(owner) || requested.length === 0 || requested.length > 8) {
      return c.json(
        {
          summary: { zh: '需要名字、钱包和至少一张电路。', en: 'A name, wallet and at least one circuit are required.' },
          errors: [boom('BAD_REQUEST', 'label, owner and 1-8 templates are required', { zh: '请求缺少名字、钱包或电路。', en: 'The package request is incomplete.' })],
          meta: meta(false),
        },
        400,
      );
    }

    const selected: PackageQuoteCircuit[] = [];
    const seen = new Set<string>();
    for (const item of requested) {
      const templateId = typeof item === 'string' ? item : '';
      const offer = byTemplate.get(templateId);
      if (!offer || !LIVE_PACKAGE_TEMPLATES.has(templateId) || seen.has(templateId)) {
        return c.json(
          {
            summary: { zh: '身份包里有未知或重复的电路。', en: 'The package has an unknown or duplicate circuit.' },
            errors: [boom('BAD_TEMPLATE', `unknown or duplicate template ${templateId}`, { zh: '电路无效或重复。', en: 'A circuit is unknown or duplicated.' })],
            meta: meta(false),
          },
          400,
        );
      }
      seen.add(templateId);
      selected.push({ role: offer.role, template: templateId, priceUsd: offer.priceUsd });
    }

    let label: string;
    try {
      label = toLabel(rawLabel, config.brand.rootName);
    } catch (error) {
      return c.json(
        {
          summary: { zh: '这个名字不合规。', en: 'That name is not valid.' },
          errors: [boom('INVALID_NAME', error instanceof Error ? error.message : String(error), { zh: '这个名字不合规。', en: 'That name is not valid.' })],
          meta: meta(false),
        },
        400,
      );
    }

    const liveAt = deps.clock();
    const existing = await quotes.findActiveByLabel(label, liveAt);
    if (existing && existing.owner.toLowerCase() !== owner.toLowerCase()) {
      return c.json(
        {
          summary: { zh: '这个名字正在被另一笔订单保留。', en: 'This name is temporarily held by another order.' },
          data: { expiresAt: existing.expiresAt.toISOString() },
          errors: [boom('NAME_RESERVED', 'another live package quote holds this label', { zh: '名字正在被另一笔订单保留。', en: 'Another order is holding this name.' })],
          meta: meta(true),
        },
        409,
      );
    }

    let onChainFree = false;
    let currentOwner: string | null = null;
    try {
      [onChainFree, currentOwner] = await Promise.all([
        chain.isLabelAvailable(label),
        chain.getOwner(label),
      ]);
    } catch (error) {
      return c.json(
        {
          summary: { zh: '链上暂时查不通。', en: 'The chain is not reachable right now.' },
          errors: [boom('CHAIN_UNAVAILABLE', error instanceof Error ? error.message : String(error), { zh: '链上暂时查不通。', en: 'The chain is not reachable right now.' })],
          meta: meta(false),
        },
        503,
      );
    }
    const upgradingExistingName =
      currentOwner !== null && currentOwner.toLowerCase() === owner.toLowerCase();
    if (currentOwner !== null && !upgradingExistingName) {
      return c.json(
        {
          summary: {
            zh: '这个名字属于另一个钱包。',
            en: 'This name belongs to another wallet.',
          },
          errors: [
            boom('NAME_TAKEN', 'the name is owned by another wallet', {
              zh: '只有当前所有者才能给这个名字添加电路。',
              en: 'Only the current owner can add circuits to this name.',
            }),
          ],
          meta: meta(true),
        },
        409,
      );
    }
    const policy = checkLabel(label, {
      config,
      reservedIndex: deps.reservedIndex,
      onChainFree: upgradingExistingName || onChainFree,
      invitation: null,
      allowPremium: true,
    });
    if (!policy.policyOk || (!upgradingExistingName && !onChainFree)) {
      return c.json(
        {
          summary: policy.summary,
          errors: policy.issues.map((issue) => ({ code: issue.code, message: issue.message })),
          meta: meta(true),
        },
        409,
      );
    }

    const ownerHasName = (await deps.names.listByOwner(owner)).length > 0;
    const nativeMode = config.pricing.purchase?.mode === 'native';
    const nativePrice = Number(config.pricing.purchase?.nativePrice ?? 0);
    const namePriceUsd = upgradingExistingName
      ? 0
      : nativeMode
        ? 0
      : policy.units !== null && policy.units >= 5
        ? ownerHasName
          ? config.pricing.additionalName?.priceUsd ?? 1
          : 0
        : policy.price?.priceUsd ?? 0;
    const circuitsPriceUsd = nativeMode
      ? nativePrice
      : selected.reduce((sum, entry) => sum + entry.priceUsd, 0);
    const quote = await quotes.insertQuote({
      id: randomUUID(),
      label,
      owner,
      circuits: selected,
      namePriceUsd,
      circuitsPriceUsd,
      totalUsd: nativeMode
        ? nativePrice
        : Math.round((namePriceUsd + circuitsPriceUsd) * 100) / 100,
      currency: config.pricing.purchase?.currency ?? config.pricing.currency,
      chainId: config.chains.l2.chainId,
      txHash: null,
      node: null,
      circuitIds: [],
      expiresAt: new Date(
        liveAt.getTime() + (config.pricing.purchase?.quoteTtlMinutes ?? 15) * 60 * 1000,
      ),
    });
    if (!quote) {
      return c.json(
        {
          summary: { zh: '这个名字刚刚被另一笔订单保留。', en: 'Another order just reserved this name.' },
          errors: [boom('NAME_RESERVED', 'the label was reserved concurrently', { zh: '名字刚被其他订单保留。', en: 'Another order just reserved this name.' })],
          meta: meta(true),
        },
        409,
      );
    }

    return c.json(
      {
        summary: {
          zh: `${label} 身份包已保留 ${Math.round((quote.expiresAt.getTime() - liveAt.getTime()) / 60000)} 分钟。`,
          en: `${label} is held for ${Math.round((quote.expiresAt.getTime() - liveAt.getTime()) / 60000)} minutes.`,
        },
        data: {
          ...quote,
          priceUsd: config.pricing.purchase?.priceUsd ?? quote.totalUsd,
          owner,
          paymentMode: nativeMode ? 'native' : 'erc20',
          nativePrice: nativeMode ? String(config.pricing.purchase?.nativePrice) : null,
          expiresAt: quote.expiresAt.toISOString(),
          createdAt: quote.createdAt.toISOString(),
          fullName: `${label}.${config.brand.rootName}`,
        },
        errors: [],
        meta: meta(true),
      },
      201,
    );
  });

  app.get('/v1/packages/quotes/:id', async (c) => {
    if (!quotes) {
      return c.json({ summary: { zh: '报价不存在。', en: 'Quote not found.' }, errors: [boom('NOT_FOUND', 'no package quote store', { zh: '报价不存在。', en: 'Quote not found.' })], meta: meta(false) }, 404);
    }
    const quote = await quotes.findQuote(c.req.param('id'));
    if (!quote) {
      return c.json({ summary: { zh: '报价不存在。', en: 'Quote not found.' }, errors: [boom('NOT_FOUND', 'package quote not found', { zh: '报价不存在。', en: 'Quote not found.' })], meta: meta(true) }, 404);
    }
    return c.json({
      summary: { zh: '身份包报价。', en: 'Identity package quote.' },
      data: {
        ...quote,
        priceUsd: config.pricing.purchase?.priceUsd ?? quote.totalUsd,
        fullName: `${quote.label}.${config.brand.rootName}`,
        expiresAt: quote.expiresAt.toISOString(),
        createdAt: quote.createdAt.toISOString(),
      },
      errors: [],
      meta: meta(true),
    });
  });

  app.post('/v1/packages/quotes/:id/cancel', async (c) => {
    if (!quotes) {
      return c.json({ summary: { zh: '报价不存在。', en: 'Quote not found.' }, errors: [boom('NOT_FOUND', 'no package quote store', { zh: '报价不存在。', en: 'Quote not found.' })], meta: meta(false) }, 404);
    }
    const body = readJsonObject(await c.req.json().catch(() => null));
    const owner = typeof body?.owner === 'string' ? body.owner : '';
    if (!isAddress(owner)) {
      return c.json({ summary: { zh: '需要钱包地址。', en: 'A wallet address is required.' }, errors: [boom('BAD_REQUEST', 'owner is required', { zh: '需要钱包地址。', en: 'A wallet address is required.' })], meta: meta(false) }, 400);
    }
    const quote = await quotes.cancelQuote(c.req.param('id'), owner, deps.clock());
    if (!quote) {
      return c.json({ summary: { zh: '不能取消这笔报价。', en: 'That quote cannot be cancelled.' }, errors: [boom('NOT_FOUND', 'quote not found, expired or owned by another wallet', { zh: '不能取消这笔报价。', en: 'That quote cannot be cancelled.' })], meta: meta(true) }, 404);
    }
    return c.json({
      summary: { zh: '报价已取消。', en: 'The quote was cancelled.' },
      data: {
        ...quote,
        priceUsd: config.pricing.purchase?.priceUsd ?? quote.totalUsd,
        owner,
        expiresAt: quote.expiresAt.toISOString(),
        createdAt: quote.createdAt.toISOString(),
      },
      errors: [],
      meta: meta(true),
    });
  });

  app.post('/v1/packages/quotes/:id/checkout', async (c) => {
    if (!quotes) {
      return c.json({ summary: { zh: '报价不存在。', en: 'Quote not found.' }, errors: [boom('NOT_FOUND', 'no package quote store', { zh: '报价不存在。', en: 'Quote not found.' })], meta: meta(false) }, 404);
    }
    const checkout = config.chains.l2.packageCheckout as Address | '';
    const processor = config.chains.tapeout?.processor as Address | '';
    const purchase = config.pricing.purchase;
    const quoteKey = process.env.TAPEID_PACKAGE_QUOTE_KEY as Hex | undefined;
    if (!checkout || !processor || !purchase?.enabled || !quoteKey || !deps.tapeoutReader) {
      return c.json(
        {
          summary: { zh: '身份包一键铸造还没有开放。', en: 'Atomic package checkout is not enabled.' },
          errors: [boom('NOT_ENABLED', 'checkout, payment, processor and quote signer must be configured', { zh: '身份包一键铸造还没有开放。', en: 'Atomic package checkout is not enabled.' })],
          meta: meta(false),
        },
        503,
      );
    }
    const body = readJsonObject(await c.req.json().catch(() => null));
    const owner = typeof body?.owner === 'string' ? body.owner : '';
    const registerDeadline = Number(body?.registerDeadline);
    if (
      !isAddress(owner) ||
      !Number.isInteger(registerDeadline) ||
      registerDeadline <= deps.clock().getTime() / 1000
    ) {
      return c.json({ summary: { zh: '需要有效钱包和签名期限。', en: 'A valid wallet and register deadline are required.' }, errors: [boom('BAD_REQUEST', 'owner and future registerDeadline are required', { zh: '请求不完整。', en: 'The request is incomplete.' })], meta: meta(false) }, 400);
    }
    const quote = await quotes.findQuote(c.req.param('id'));
    if (
      !quote ||
      quote.status !== 'open' ||
      quote.expiresAt <= deps.clock() ||
      quote.owner.toLowerCase() !== owner.toLowerCase()
    ) {
      return c.json({ summary: { zh: '这笔报价已经失效。', en: 'That quote is no longer usable.' }, errors: [boom('QUOTE_EXPIRED', 'quote is closed, expired or owned by another wallet', { zh: '报价已经失效。', en: 'The quote is no longer usable.' })], meta: meta(true) }, 409);
    }
    const existingOwner = await chain.getOwner(quote.label);
    const upgradeExistingName =
      existingOwner !== null && existingOwner.toLowerCase() === owner.toLowerCase();
    if (existingOwner !== null && !upgradeExistingName) {
      return c.json(
        {
          summary: { zh: '这个名字属于另一个钱包。', en: 'This name belongs to another wallet.' },
          errors: [
            boom('NAME_TAKEN', 'name owner does not match the quote owner', {
              zh: '只有名字所有者可以添加电路。',
              en: 'Only the name owner can add circuits.',
            }),
          ],
          meta: meta(true),
        },
        409,
      );
    }

    const circuits = quote.circuits.map((entry) => {
      const template = templateById(entry.template);
      if (!template) throw new Error(`unknown template ${entry.template}`);
      const forged = forge(template.spec, 'gates');
      const nIn = template.spec.inputs.reduce((sum, field) => sum + field.bits, 0);
      const nOut = template.spec.outputs.reduce((sum, field) => sum + field.bits, 0);
      return { netlist: netlistBytes(forged.netlist), nIn, nOut };
    });
    const circuitsHash = keccak256(
      encodeAbiParameters(
        [
          {
            type: 'tuple[]',
            components: [
              { name: 'netlist', type: 'bytes' },
              { name: 'nIn', type: 'uint32' },
              { name: 'nOut', type: 'uint32' },
            ],
          },
        ],
        [circuits],
      ),
    );
    const nativeMode = purchase.mode === 'native';
    const paymentAmount = nativeMode
      ? parseEther(purchase.nativePrice ?? '0')
      : BigInt(toBaseUnits(quote.totalUsd, purchase.tokenDecimals));
    const orderDeadline = Math.floor(quote.expiresAt.getTime() / 1000);
    const order = {
      buyer: owner as Address,
      label: quote.label,
      paymentToken: (nativeMode ? zeroAddress : purchase.token) as Address,
      treasury: purchase.treasury as Address,
      paymentAmount,
      circuitsHash,
      deadline: BigInt(orderDeadline),
    };

    const signer = privateKeyToAccount(quoteKey);
    const quoteSignature = await signer.signTypedData({
      domain: {
        name: 'TapeIDPackageCheckout',
        version: '1',
        chainId: config.chains.l2.chainId,
        verifyingContract: checkout,
      },
      types: PACKAGE_ORDER_TYPES,
      primaryType: 'PackageOrder',
      message: order,
    });

    const prices = await deps.tapeoutReader.prices(processor);
    const totalValueWei =
      BigInt(circuits.length) * prices.tapeoutFeeWei +
      (nativeMode ? paymentAmount : 0n);

    return c.json({
      summary: {
        zh: upgradeExistingName
          ? `一笔交易将为 ${quote.label}.${config.brand.rootName} 添加 ${circuits.length} 张电路。`
          : `一笔交易将同时铸造 ${circuits.length} 张电路并注册 ${quote.label}.${config.brand.rootName}。`,
        en: upgradeExistingName
          ? `One transaction will add ${circuits.length} circuit(s) to ${quote.label}.${config.brand.rootName}.`
          : `One transaction will mint ${circuits.length} circuit(s) and register ${quote.label}.${config.brand.rootName}.`,
      },
      data: {
        quoteId: quote.id,
        label: quote.label,
        owner,
        checkout,
        chainId: config.chains.l2.chainId,
        to: checkout,
        value: totalValueWei.toString(),
        paymentMode: nativeMode ? 'native' : 'erc20',
        paymentToken: nativeMode ? zeroAddress : purchase.token,
        treasury: purchase.treasury,
        paymentAmount: paymentAmount.toString(),
        paymentDecimals: nativeMode ? 18 : purchase.tokenDecimals,
        nandSource: 'tapeid-reserve',
        upgradeExistingName,
        processor,
        order: {
          ...order,
          paymentAmount: paymentAmount.toString(),
          deadline: orderDeadline.toString(),
        },
        circuits,
        quoteSignature,
        registerDeadline,
        registerTypedData:
          !upgradeExistingName && registerTypedDataDomain
            ? {
                domain: registerTypedDataDomain,
                types: {
                  Register: [
                    { name: 'label', type: 'string' },
                    { name: 'owner', type: 'address' },
                    { name: 'deadline', type: 'uint256' },
                  ],
                },
                primaryType: 'Register',
                message: { label: quote.label, owner, deadline: registerDeadline },
              }
            : null,
      },
      errors: [],
      meta: meta(true),
    });
  });

  app.post('/v1/packages/quotes/:id/settle', async (c) => {
    if (!quotes) {
      return c.json({ summary: { zh: '报价不存在。', en: 'Quote not found.' }, errors: [boom('NOT_FOUND', 'no package quote store', { zh: '报价不存在。', en: 'Quote not found.' })], meta: meta(false) }, 404);
    }
    const body = readJsonObject(await c.req.json().catch(() => null));
    const owner = typeof body?.owner === 'string' ? body.owner : '';
    const txHash = typeof body?.txHash === 'string' ? body.txHash : '';
    if (!isAddress(owner) || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
      return c.json({ summary: { zh: '需要钱包和交易哈希。', en: 'A wallet and transaction hash are required.' }, errors: [boom('BAD_REQUEST', 'owner and txHash are required', { zh: '请求不完整。', en: 'The request is incomplete.' })], meta: meta(false) }, 400);
    }
    const quote = await quotes.findQuote(c.req.param('id'));
    if (!quote || quote.owner.toLowerCase() !== owner.toLowerCase()) {
      return c.json({ summary: { zh: '报价不存在。', en: 'Quote not found.' }, errors: [boom('NOT_FOUND', 'quote not found', { zh: '报价不存在。', en: 'Quote not found.' })], meta: meta(true) }, 404);
    }
    if (!chain.verifyPackagePurchase) {
      return c.json({ summary: { zh: '链上验证还没有配置。', en: 'Chain verification is not configured.' }, errors: [boom('NOT_ENABLED', 'verifyPackagePurchase is unavailable', { zh: '链上验证还没有配置。', en: 'Chain verification is not configured.' })], meta: meta(false) }, 503);
    }
    const checked = await chain.verifyPackagePurchase({ txHash: txHash as Hex, buyer: owner as Address });
    if (!checked.ok) {
      return c.json(
        {
          summary: { zh: '还看不到这笔身份包交易，或交易内容不匹配。', en: 'The package transaction is not visible or does not match.' },
          errors: [boom('PACKAGE_NOT_FOUND', checked.reason, { zh: '身份包交易不匹配。', en: 'The package transaction does not match.' })],
          meta: meta(true),
        },
        409,
      );
    }
    if (checked.label.toLowerCase() !== quote.label.toLowerCase()) {
      return c.json({ summary: { zh: '交易里的名字和报价不一致。', en: 'The transaction label does not match the quote.' }, errors: [boom('PACKAGE_MISMATCH', 'label mismatch', { zh: '名字和报价不一致。', en: 'The label does not match the quote.' })], meta: meta(true) }, 409);
    }
    await quotes.markSettled(
      quote.id,
      { txHash: txHash as Hex, node: checked.node, circuitIds: checked.circuitIds },
      deps.clock(),
    );
    const existing = await names.findByNormalized(quote.label);
    if (!existing) {
      await names.insert({
        label: quote.label,
        fullName: `${quote.label}.${config.brand.rootName}`,
        normalized: quote.label,
        ownerAddress: owner as Address,
        tier: quote.namePriceUsd > 0 ? 'premium' : 'free',
        status: 'active',
        registeredVia: 'web',
        agentHost: null,
        txHash: txHash as Hex,
      });
    }
    return c.json({
      summary: { zh: '身份包已上链。', en: 'The identity package is on chain.' },
      data: {
        quoteId: quote.id,
        label: quote.label,
        fullName: `${quote.label}.${config.brand.rootName}`,
        owner,
        node: checked.node,
        txHash,
        circuitIds: checked.circuitIds,
      },
      errors: [],
      meta: meta(true),
    });
  });

  app.get('/v1/packages/:name', async (c) => {
    let label: string;
    try {
      label = toLabel(c.req.param('name'), config.brand.rootName);
    } catch (error) {
      return c.json({ summary: { zh: '这个名字不合规。', en: 'That name is not valid.' }, errors: [boom('INVALID_NAME', error instanceof Error ? error.message : String(error), { zh: '这个名字不合规。', en: 'That name is not valid.' })], meta: meta(false) }, 400);
    }
    const found = await packageForName(deps, label);
    if (!found.owner) {
      return c.json({ summary: { zh: '名字还没有注册。', en: 'The name is not registered.' }, errors: [boom('NOT_FOUND', 'name not found', { zh: '名字还没有注册。', en: 'The name is not registered.' })], meta: meta(true) }, 404);
    }
    return c.json({
      summary: {
        zh: `${label}.${config.brand.rootName} 有 ${found.package?.circuits.length ?? 0} 张电路。`,
        en: `${label}.${config.brand.rootName} has ${found.package?.circuits.length ?? 0} circuit(s).`,
      },
      data: { name: `${label}.${config.brand.rootName}`, owner: found.owner, package: found.package },
      errors: [],
      meta: meta(true),
    });
  });

  app.post('/v1/packages/:name/evaluate', async (c) => {
    const ip = (c.req.header('x-forwarded-for') ?? '').split(',')[0].trim();
    if (ip && !ctx.rateLimit(c, `package-eval-ip:${ip}`, config.limits.rateLimits.passportPerHourPerIp)) {
      return c.json({ summary: { zh: '查询太频繁。', en: 'Too many evaluations.' }, errors: [boom('RATE_LIMITED', 'package evaluation rate limit reached', { zh: '查询太频繁。', en: 'Too many evaluations.' })], meta: meta(false) }, 429);
    }
    let label: string;
    try {
      label = toLabel(c.req.param('name'), config.brand.rootName);
    } catch (error) {
      return c.json({ summary: { zh: '这个名字不合规。', en: 'That name is not valid.' }, errors: [boom('INVALID_NAME', error instanceof Error ? error.message : String(error), { zh: '这个名字不合规。', en: 'That name is not valid.' })], meta: meta(false) }, 400);
    }
    const found = await packageForName(deps, label);
    if (!found.package) {
      return c.json({ summary: { zh: '这个身份包没有可用电路。', en: 'This package has no usable circuits.' }, errors: [boom('NO_PACKAGE', 'package not found or malformed', { zh: '没有可用电路。', en: 'No usable circuits.' })], meta: meta(true) }, 404);
    }
    const body = readJsonObject(await c.req.json().catch(() => null));
    const requestedRole = typeof body?.role === 'string' ? body.role : null;
    const active = found.package.circuits.filter((circuit) => circuit.active && (!requestedRole || circuit.role === requestedRole));
    if (active.length === 0) {
      return c.json({ summary: { zh: '没有匹配的活动电路。', en: 'No matching active circuit.' }, errors: [boom('NO_ACTIVE_CIRCUIT', 'no active circuit matched', { zh: '没有匹配的电路。', en: 'No matching circuit.' })], meta: meta(true) }, 409);
    }
    const results = [];
    let allChainChecked = true;
    for (const circuit of active) {
      const reader = deps.tapeoutReader;
      const template = templateById(circuit.template);
      if (!template) {
        results.push({ circuit, decision: 'unproven', reason: `unknown template ${circuit.template}` });
        continue;
      }
      if (!reader || reader.chainId !== circuit.chainId) {
        allChainChecked = false;
        results.push({
          circuit,
          decision: 'unproven',
          reason: 'the configured evaluator is not connected to this circuit chain',
        });
        continue;
      }
      const check = await checkTemplateCircuit(reader, {
        processor: circuit.processor,
        circuitId: circuit.circuitId,
        template: circuit.template,
        expectedOwner: found.owner ?? undefined,
      });
      if (!check.ok) {
        allChainChecked = false;
        results.push({
          circuit,
          decision: 'unproven',
          reason: check.problems.join('; ') || 'circuit verification failed',
        });
        continue;
      }
      if (circuit.template === 'agent-spend' && found.rules) {
        const terms = found.rules;
        const payment = readJsonObject(body?.payment);
        const amountUsd = Number(payment?.amountUsd);
        const spentTodayUsd = Number(payment?.spentTodayUsd ?? 0);
        const payee = typeof payment?.payee === 'string' ? payment.payee.toLowerCase() : '';
        if (!Number.isFinite(amountUsd) || amountUsd < 0 || !Number.isFinite(spentTodayUsd) || spentTodayUsd < 0 || !isAddress(payee)) {
          results.push({ circuit, decision: 'unproven', reason: 'payment.amountUsd, payment.spentTodayUsd and payment.payee are required' });
          continue;
        }
        const inputWord = pack(template.spec.inputs, {
          amount: amountSteps(amountUsd, terms.unitUsd),
          left_today: leftSteps(Math.max(0, terms.dailyBudgetUsd - spentTodayUsd), terms.unitUsd),
          payee_known: terms.payees.some((entry) => entry.toLowerCase() === payee) ? 1 : 0,
          human_ok: payment?.humanApproved === true ? 1 : 0,
        });
        const [outputWord] = await reader.evalWords(
          circuit.processor,
          circuit.circuitId,
          [inputWord],
          template.spec.inputs.length,
          template.spec.outputs.length,
        );
        const answer = verdictOf(outputWord);
        results.push({
          circuit,
          decision: answer.allow ? 'allow' : answer.ask_human ? 'ask' : 'deny',
          chainId: circuit.chainId,
          processor: circuit.processor,
          circuitId: circuit.circuitId,
          inputWord,
          outputWord,
          output: { allow: answer.allow, askHuman: answer.ask_human },
          engine: reader.chainId === 196 ? 'xlayer-eval' : 'tapeout-eval',
        });
        continue;
      }
      const inputValues = readJsonObject(body?.inputs);
      if (!inputValues) {
        results.push({ circuit, decision: 'unproven', reason: 'inputs are required for this template' });
        continue;
      }
      const missing = template.spec.inputs.filter((field) => !Number.isInteger(inputValues[field.name]));
      if (missing.length > 0) {
        results.push({ circuit, decision: 'unproven', reason: `missing integer inputs: ${missing.map((field) => field.name).join(', ')}` });
        continue;
      }
      const forged = forge(template.spec, 'gates');
      const word = pack(template.spec.inputs, inputValues as Record<string, number>);
      const [outputWord] = reader
        ? await reader.evalWords(
            circuit.processor,
            circuit.circuitId,
            [word],
            template.spec.inputs.length,
            template.spec.outputs.length,
          )
        : [evalWord(forged.netlist, word)];
      results.push({
        circuit,
        decision: 'computed',
        chainId: circuit.chainId,
        processor: circuit.processor,
        circuitId: circuit.circuitId,
        inputWord: word,
        outputWord,
        output: unpack(template.spec.outputs, outputWord),
        engine: reader ? (reader.chainId === 196 ? 'xlayer-eval' : 'tapeout-eval') : 'local-preview',
      });
    }

    const decisions = new Set(results.map((entry) => entry.decision));
    const decision = decisions.has('deny') ? 'deny' : decisions.has('ask') ? 'ask' : decisions.has('unproven') ? 'unproven' : decisions.has('allow') ? 'allow' : 'computed';
    const receiptHash = keccak256(
      stringToHex(
        canonicalJson({
          name: `${label}.${config.brand.rootName}`,
          owner: found.owner,
          decision,
          results,
          request: body ?? null,
        }),
      ),
    );
    return c.json({
      summary: {
        zh: `身份包评估结果：${decision}。`,
        en: `Package decision: ${decision}.`,
      },
      data: {
        name: `${label}.${config.brand.rootName}`,
        owner: found.owner,
        decision,
        receiptHash,
        results,
        note: 'This endpoint evaluates rules. Enforcement requires a signer or smart account that refuses to sign a denied action.',
      },
      errors: [],
      meta: meta(allChainChecked),
    });
  });

  app.post('/v1/packages/:name/interpret', async (c) => {
    let label: string;
    try {
      label = toLabel(c.req.param('name'), config.brand.rootName);
    } catch (error) {
      return c.json({ summary: { zh: '这个名字不合规。', en: 'That name is not valid.' }, errors: [boom('INVALID_NAME', error instanceof Error ? error.message : String(error), { zh: '这个名字不合规。', en: 'That name is not valid.' })], meta: meta(false) }, 400);
    }
    const body = readJsonObject(await c.req.json().catch(() => null));
    const instruction = typeof body?.instruction === 'string' ? body.instruction.trim() : '';
    if (!instruction) {
      return c.json({ summary: { zh: '请用一句话说明要改什么。', en: 'Describe the change in one sentence.' }, errors: [boom('BAD_REQUEST', 'instruction is required', { zh: '需要修改说明。', en: 'An instruction is required.' })], meta: meta(false) }, 400);
    }
    const found = await packageForName(deps, label);
    if (!found.card?.tapeid?.rules) {
      return c.json({ summary: { zh: '这个身份包还没有付款规则。', en: 'This package has no payment rule.' }, errors: [boom('NO_PAYMENT_RULE', 'payment rule is missing', { zh: '没有付款规则。', en: 'No payment rule exists.' })], meta: meta(true) }, 409);
    }
    const budgetMatch = instruction.match(/(?:每天|每日|daily|per day)[^\d$]{0,12}(?:\$|usd\s*)?([0-9]+(?:\.[0-9]+)?)/i)
      ?? instruction.match(/(?:\$|usd\s*)([0-9]+(?:\.[0-9]+)?)[^\n]{0,20}(?:每天|每日|daily|per day)/i);
    const addresses = [...instruction.matchAll(/0x[0-9a-fA-F]{40}/g)].map((match) => match[0].toLowerCase());
    const remove = /(remove|delete|删除|移除)/i.test(instruction);
    const changes: Record<string, unknown> = {};
    if (budgetMatch) changes.dailyBudgetUsd = Number(budgetMatch[1]);
    if (addresses.length > 0) changes.payees = { operation: remove ? 'remove' : 'add', addresses };
    if (Object.keys(changes).length === 0) {
      return c.json({
        summary: { zh: '没有识别出可修改的参数。', en: 'No supported parameter change was found.' },
        data: { changes: null, requiresNewCircuit: true },
        errors: [],
        meta: meta(true),
      });
    }
    const current = found.card.tapeid.rules;
    const next = {
      ...current,
      ...(budgetMatch ? { dailyBudgetUsd: Number(budgetMatch[1]) } : {}),
      ...(addresses.length > 0
        ? {
            payees: remove
              ? current.payees.filter((entry) => !addresses.includes(entry.toLowerCase()))
              : [...new Set([...current.payees.map((entry) => entry.toLowerCase()), ...addresses])],
          }
        : {}),
    };
    return c.json({
      summary: { zh: '已生成修改预览，尚未发布。', en: 'A change preview was generated; nothing was published.' },
      data: {
        current,
        changes,
        proposed: next,
        requiresNewCircuit: false,
        requiresOwnerSignature: true,
      },
      errors: [],
      meta: meta(true),
    });
  });

  app.get('/v1/market/listings', async (c) => {
    if (!chain.listPackageListings || !config.chains.l2.packageMarket) {
      return c.json({
        summary: { zh: '身份包市场还没有配置。', en: 'The package market is not configured.' },
        data: { listings: [] },
        errors: [],
        meta: meta(false),
      });
    }
    try {
      const [listings, indexedNames] = await Promise.all([
        chain.listPackageListings(100),
        deps.names.listAll(),
      ]);
      const namesByToken = new Map(
        indexedNames.map((entry) => [
          BigInt(namehash(entry.fullName)).toString(),
          entry.fullName,
        ]),
      );
      const paymentDecimals = config.pricing.purchase?.tokenDecimals ?? 18;
      return c.json({
        summary: {
          zh: `当前有 ${listings.length} 个整包挂单。`,
          en: `${listings.length} whole package listing(s) are active.`,
        },
        data: {
          listings: listings.map((entry) => ({
            ...entry,
            fullName: namesByToken.get(entry.nameTokenId) ?? null,
            priceDecimal: Number(BigInt(entry.priceBaseUnits)) / 10 ** paymentDecimals,
            circuits: entry.circuits,
          })),
        },
        errors: [],
        meta: meta(true),
      });
    } catch (error) {
      return c.json(
        {
          summary: { zh: '市场暂时读不到。', en: 'The market could not be read right now.' },
          data: { listings: [] },
          errors: [boom('MARKET_UNAVAILABLE', error instanceof Error ? error.message : String(error), { zh: '市场暂时读不到。', en: 'The market could not be read.' })],
          meta: meta(false),
        },
        503,
      );
    }
  });
}
