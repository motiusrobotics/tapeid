import type { Hono, Context } from 'hono';
import { isAddress } from 'viem';
import {
  CARD_TEXT_KEY,
  parseCardDataUri,
  validateRulesCertificate,
  type RulesCertificate,
  type TapeidConfig,
} from '@tapeid/core';
import {
  approveTokenTx,
  checkCertificate,
  judgeTransfers,
  mintNandTx,
  spendCircuit,
  tapeoutTx,
  templateById,
  SPEND_TEMPLATE_ID,
  X_LAYER_BEM,
  type CertificateCheck,
  type RecordTransfer,
} from '@tapeid/circuit';
import type { TapeidDeps } from '../deps.js';
import type { PassportIndexer } from '../passport/indexer.js';
import { boom, toLabel, type ApiMeta } from '../http.js';

/**
 * Rule certificates and the rule record.
 *
 *   GET  /v1/rules                 the spending-guard circuit and where it is taped out
 *   POST /v1/rules/transactions    unsigned transactions to buy NAND and tape it out
 *   GET  /v1/rules/:name           a name's certificate, checked on chain, and its record
 *
 * Nothing here signs or holds keys. The record is a replay of real transfers
 * through the circuit after the fact: it does not stop a payment.
 */
export interface RulesRouteContext {
  deps: TapeidDeps;
  meta: (verified: boolean) => ApiMeta;
  rateLimit: (c: Context, key: string, limitPerHour: number) => boolean;
  getPassportIndexer: () => PassportIndexer | null;
  /** Genesis offer: free short names given for certificates so far. */
  bonus?: { open(): boolean; units(): number; stats(): Promise<{ given: number; cap: number }> };
}

const CHECK_TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 50;

function tapeoutConfig(config: TapeidConfig) {
  const t = config.chains.tapeout;
  return t && t.processor ? t : null;
}

export function registerRulesRoutes(app: Hono, ctx: RulesRouteContext): void {
  const { deps, meta } = ctx;
  const { config, chain } = deps;
  const checks = new Map<string, { at: number; check: CertificateCheck }>();

  const notReady = (c: Context) =>
    c.json(
      {
        summary: { zh: '规则证书还没开放。', en: 'Rule certificates are not open yet.' },
        errors: [
          boom('NOT_ENABLED', 'no TapeID processor is configured', {
            zh: 'TapeID 处理器还没创建。',
            en: 'The TapeID processor has not been created yet.',
          }),
        ],
        meta: meta(false),
      },
      503,
    );

  function circuitView() {
    const circuit = spendCircuit();
    const template = templateById(SPEND_TEMPLATE_ID)!;
    return {
      template: SPEND_TEMPLATE_ID,
      title: template.title,
      sentence: template.sentence,
      inputs: circuit.spec.inputs,
      outputs: circuit.spec.outputs,
      gates: circuit.stats.gates,
      depth: circuit.stats.depth,
      cases: circuit.stats.cases,
      bytes: circuit.bytes,
    };
  }

  app.get('/v1/rules', async (c) => {
    const t = config.chains.tapeout;
    let prices: Record<string, string> | null = null;
    if (t?.processor && deps.tapeoutReader) {
      try {
        const p = await deps.tapeoutReader.prices(t.processor);
        prices = {
          transistors: p.transistors,
          mintPriceWei: p.mintPriceWei.toString(),
          protocolFeeWei: p.protocolFeeWei.toString(),
          tapeoutFeeWei: p.tapeoutFeeWei.toString(),
        };
      } catch {
        prices = null;
      }
    }
    c.header('Cache-Control', 'public, max-age=60');
    return c.json({
      summary: {
        zh: '规则证书用的电路：AI 花钱底线。',
        en: 'The circuit behind rule certificates: the AI spending guard.',
      },
      data: {
        circuit: circuitView(),
        tapeout: t
          ? {
              chainId: t.chainId,
              factory: t.factory,
              processor: t.processor || null,
              transistors: prices?.transistors ?? (t.transistors || null),
              ready: Boolean(t.processor),
              prices,
            }
          : null,
        bonus: ctx.bonus
          ? { open: ctx.bonus.open(), units: ctx.bonus.units(), ...(await ctx.bonus.stats()) }
          : null,
        notes: [
          'The certificate is a public promise plus an after-the-fact record. It does not stop a payment before it is sent.',
          'Every certificate uses the same circuit bytes; the owner’s budget and payee list live on the name card.',
        ],
      },
      errors: [],
      meta: meta(prices !== null),
    });
  });

  app.post('/v1/rules/transactions', async (c) => {
    const t = tapeoutConfig(config);
    if (!t || !deps.tapeoutReader) return notReady(c);
    const body = (await c.req.json().catch(() => ({}))) as { wallet?: string };
    if (!body.wallet || !isAddress(body.wallet)) {
      return c.json(
        {
          summary: { zh: '需要钱包地址。', en: 'A wallet address is required.' },
          errors: [boom('INVALID_INPUT', 'wallet must be an address', { zh: '需要钱包地址。', en: 'A wallet address is required.' })],
          meta: meta(false),
        },
        400,
      );
    }
    const circuit = spendCircuit();
    const reader = deps.tapeoutReader;
    const prices = await reader.prices(t.processor);
    const balance = await reader.nandBalance(prices.transistors, body.wallet);
    const need = Math.max(0, circuit.stats.gates - Number(balance));
    const transactions = [];
    const paymentToken = t.chainId === 196 ? X_LAYER_BEM : null;
    if (need > 0) {
      const paymentAmountWei =
        BigInt(need) * prices.mintPriceWei + prices.protocolFeeWei;
      if (paymentToken) {
        const [tokenBalance, allowance] = await Promise.all([
          reader.erc20Balance
            ? reader.erc20Balance(paymentToken, body.wallet)
            : Promise.resolve(null),
          reader.erc20Allowance
            ? reader.erc20Allowance(paymentToken, body.wallet, prices.transistors)
            : Promise.resolve(null),
        ]);
        if (tokenBalance !== null && tokenBalance < paymentAmountWei) {
          return c.json(
            {
              summary: {
                zh: `BEM 不足：需要 ${paymentAmountWei.toString()} 个最小单位。`,
                en: `Not enough BEM: ${paymentAmountWei.toString()} base units are required.`,
              },
              data: {
                paymentToken,
                tokenBalance: tokenBalance.toString(),
                paymentAmountWei: paymentAmountWei.toString(),
              },
              errors: [
                boom('INSUFFICIENT_TOKEN', 'the wallet does not hold enough BEM', {
                  zh: '钱包里的 BEM 不够购买 NAND。',
                  en: 'The wallet does not hold enough BEM to buy NAND.',
                }),
              ],
              meta: meta(true),
            },
            409,
          );
        }
        if (allowance === null || allowance < paymentAmountWei) {
          transactions.push({
            step: 'approve-nand-token',
            ...approveTokenTx({
              chainId: t.chainId,
              token: paymentToken,
              spender: prices.transistors,
              amountWei: paymentAmountWei,
            }),
          });
        }
      }
      transactions.push({
        step: 'buy-nand',
        ...mintNandTx({
          chainId: t.chainId,
          transistors: prices.transistors,
          amount: need,
          mintPriceWei: prices.mintPriceWei,
          protocolFeeWei: prices.protocolFeeWei,
          paymentToken: paymentToken ?? undefined,
        }),
      });
    }
    transactions.push({
      step: 'tapeout',
      ...tapeoutTx({ chainId: t.chainId, processor: t.processor, netlist: circuit.netlist, tapeoutFeeWei: prices.tapeoutFeeWei }),
    });
    const totalWei = transactions.reduce((sum, tx) => sum + BigInt(tx.value), 0n);
    return c.json({
      summary: {
        zh: `需要 ${circuit.stats.gates} 个 NAND，钱包里已有 ${balance}；按顺序签 ${transactions.length} 笔交易。`,
        en: `Needs ${circuit.stats.gates} NAND, the wallet holds ${balance}; sign ${transactions.length} transaction(s) in order.`,
      },
      data: {
        wallet: body.wallet,
        nandNeeded: circuit.stats.gates,
        nandHeld: balance.toString(),
        totalValueWei: totalWei.toString(),
        transactions,
      },
      errors: [],
      meta: meta(true),
    });
  });

  app.get('/v1/rules/:name', async (c) => {
    const ip = (c.req.header('x-forwarded-for') ?? '').split(',')[0].trim();
    if (ip && !ctx.rateLimit(c, `rules-ip:${ip}`, config.limits.rateLimits.passportPerHourPerIp)) {
      return c.json(
        {
          summary: { zh: '查询太频繁，稍后再试。', en: 'Too many reads; try again later.' },
          errors: [boom('RATE_LIMITED', 'rules rate limit reached', { zh: '查询太频繁。', en: 'Too many reads; try again later.' })],
          meta: meta(false),
        },
        429,
      );
    }

    let label: string;
    try {
      label = toLabel(c.req.param('name'), config.brand.rootName);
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
    const fullName = `${label}.${config.brand.rootName}`;

    const owner = await chain.getOwner(label).catch(() => null);
    if (!owner) {
      return c.json(
        {
          summary: { zh: `${fullName} 还没有被注册。`, en: `${fullName} is not registered yet.` },
          data: { name: fullName, certificate: null },
          errors: [],
          meta: meta(true),
        },
        404,
      );
    }

    let certificate: RulesCertificate | null = null;
    let certificateErrors: string[] = [];
    try {
      const record = await chain.readText(label, CARD_TEXT_KEY);
      const parsed = record ? (parseCardDataUri(record) as unknown as Record<string, unknown> | null) : null;
      const raw = parsed?.rules ?? (parsed?.tapeid as { rules?: unknown } | undefined)?.rules;
      if (raw !== undefined) {
        const validation = validateRulesCertificate(raw);
        certificate = validation.certificate ?? null;
        certificateErrors = validation.errors;
      }
    } catch {
      certificate = null;
    }

    if (!certificate) {
      return c.json({
        summary: {
          zh: certificateErrors.length ? `${fullName} 的规则证书格式不对。` : `${fullName} 还没有规则证书。`,
          en: certificateErrors.length ? `${fullName} has a malformed rule certificate.` : `${fullName} has no rule certificate yet.`,
        },
        data: { name: fullName, owner, certificate: null, problems: certificateErrors },
        errors: [],
        meta: meta(true),
      });
    }

    // On-chain check, cached: the circuit cannot change once taped out, only
    // its owner can (the NFT can be transferred).
    let check: CertificateCheck | null = null;
    if (deps.tapeoutReader && certificate.chainId === deps.tapeoutReader.chainId) {
      const key = `${certificate.processor}:${certificate.circuitId}:${owner.toLowerCase()}`;
      const cached = checks.get(key);
      if (cached && Date.now() - cached.at < CHECK_TTL_MS) {
        check = cached.check;
      } else {
        try {
          check = await checkCertificate(deps.tapeoutReader, {
            processor: certificate.processor,
            circuitId: certificate.circuitId,
            expectedOwner: owner,
          });
          checks.set(key, { at: Date.now(), check });
        } catch {
          check = null;
        }
      }
    }

    // The record: outgoing stablecoin transfers of the bound payment address,
    // as the passport scanner already stores them.
    let record: ReturnType<typeof judgeTransfers> | null = null;
    let bound = false;
    const indexer = ctx.getPassportIndexer();
    if (indexer) {
      const snapshot = await indexer.getPassport(label);
      if (snapshot.binding) {
        bound = true;
        const tokens = new Map(
          (config.chains.payments?.chains ?? []).map((ch) => [ch.token.toLowerCase(), ch]),
        );
        const rows = await deps.paymentTransfers.listByBinding(snapshot.binding.id);
        const transfers: RecordTransfer[] = [];
        for (const row of rows) {
          const token = tokens.get(row.token.toLowerCase());
          if (!token) continue;
          const usd = (Number(BigInt(row.valueBaseUnits)) / 10 ** token.decimals) * token.usdPerToken;
          transfers.push({
            txHash: row.txHash,
            logIndex: row.logIndex,
            to: row.to.toLowerCase(),
            usd,
            timestamp: row.timestamp,
            chainId: row.chainId,
            tokenSymbol: token.tokenSymbol,
          });
        }
        record = judgeTransfers(transfers, certificate);
      }
    }

    const explorer = config.chains.l2.explorer;
    c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return c.json({
      summary: record
        ? {
            zh: `${fullName}：${record.summary.total} 笔付款，守规 ${record.summary.ok}，该问人 ${record.summary.ask}，超额 ${record.summary.over}。`,
            en: `${fullName}: ${record.summary.total} payments, ${record.summary.ok} within the rule, ${record.summary.ask} should have asked, ${record.summary.over} over budget.`,
          }
        : {
            zh: `${fullName} 有规则证书，还没有绑定付款地址，所以没有战绩。`,
            en: `${fullName} has a rule certificate but no payment address bound, so there is no record yet.`,
          },
      data: {
        name: fullName,
        owner,
        certificate,
        circuit: { gates: spendCircuit().stats.gates, bytes: spendCircuit().bytes },
        check,
        bound,
        record: record
          ? {
              summary: record.summary,
              entries: record.entries
                .slice(-MAX_ENTRIES)
                .reverse()
                .map((entry) => ({
                  ...entry,
                  explorerUrl: explorer ? `${explorer}/tx/${entry.txHash}` : undefined,
                })),
            }
          : null,
        notes: [
          'Budgets reset at 00:00 UTC. Every transfer counts towards the day, whatever its verdict.',
          'Nothing on chain says whether a person approved a payment, so a payment to a payee outside the list shows as "should have asked".',
          'This is a record of what happened, judged by the owner’s own published rule. It is not a credit score.',
        ],
      },
      errors: [],
      meta: meta(check?.ok ?? false),
    });
  });
}

