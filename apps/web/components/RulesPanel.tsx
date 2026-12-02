'use client';

import { useEffect, useState } from 'react';
import { ApiError, fetchRules, type RulesData } from '@/lib/api';
import { localized, type Locale } from '@/lib/locale';

const VERDICT_TEXT = {
  ok: 'Within the rule',
  ask: 'Should have asked a person',
  over: 'Over the daily budget',
} as const;

const VERDICT_CLASS = {
  ok: 'status status-ok',
  ask: 'status status-warn',
  over: 'status status-danger',
} as const;

/**
 * The public rule-certificate panel on a name page: the rule the owner
 * published, whether the circuit on chain is really that rule, and how the
 * bound wallet's real payments measured up against it.
 *
 * What this panel may never say: that the certificate protects money. It is a
 * promise and an after-the-fact record; it does not stop a payment.
 */
export function RulesPanel({ label, locale }: { label: string; locale: Locale }) {
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  const [data, setData] = useState<RulesData | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'unavailable' | 'off'>('loading');

  useEffect(() => {
    let cancelled = false;
    fetchRules(label)
      .then((payload) => {
        if (cancelled) return;
        setData(payload.data);
        setState('ok');
      })
      .catch((error) => {
        if (cancelled) return;
        setState(error instanceof ApiError && error.status === 404 ? 'off' : 'unavailable');
      });
    return () => {
      cancelled = true;
    };
  }, [label]);

  if (state === 'off') return null;

  const cert = data?.certificate ?? null;
  const record = data?.record ?? null;
  const check = data?.check ?? null;

  return (
    <div className="panel">
      <h2 className="faq-q" style={{ fontSize: 18 }}>
        {tr('Spending rule', '消费规则')}
      </h2>

      {state === 'loading' ? (
        <p className="body-2" style={{ fontSize: 15 }}>
          {tr('Reading the rule certificate…', '正在读取规则电路…')}
        </p>
      ) : null}

      {state === 'unavailable' ? (
        <div className="notice notice-info">
          {tr(
            'The rule certificate could not be read just now. Refresh in a moment — we do not guess.',
            '暂时无法读取规则电路，请稍后刷新；我们不会猜测数据。',
          )}
        </div>
      ) : null}

      {state === 'ok' && !cert ? (
        <div className="notice notice-info">
          {data?.problems?.length
            ? tr('This name has a rule certificate, but it is malformed, so it is not shown.', '这个名字有规则电路，但格式无效，因此暂不显示。')
            : tr("No rule certificate yet. The owner can tape out a spending rule for this name's agent and publish it on the card.", '还没有规则电路。所有者可以为这个名字背后的 Agent 流片一张消费规则，并随身份卡发布。')}
        </div>
      ) : null}

      {cert ? (
        <>
          <p className="body-2" style={{ fontSize: 16 }}>
            {tr(
              `Anything over what is left of today's $${cert.dailyBudgetUsd} is refused; a payee on the owner's list of ${cert.payees.length} or a person's approval lets a payment through; anything else is put to a person.`,
              `超过今天剩余 $${cert.dailyBudgetUsd} 额度的付款会被拒绝；收款方在白名单（${cert.payees.length} 个）中，或已有人工批准，则允许付款；其他情况先交给人确认。`,
            )}
          </p>
          <dl className="kv">
            <dt>{tr('Circuit', '电路')}</dt>
            <dd className="mono-break">
              {tr(`#${cert.circuitId} on processor ${cert.processor}`, `#${cert.circuitId}，处理器 ${cert.processor}`)}
            </dd>
            <dt>{tr('Counted in', '计量单位')}</dt>
            <dd>{tr(`steps of $${cert.unitUsd}, budget resets at 00:00 UTC`, `每档 $${cert.unitUsd}，预算在 UTC 00:00 重置`)}</dd>
            <dt>{tr('On chain', '链上核验')}</dt>
            <dd>
              {check === null ? (
                tr('not checked just now', '暂时未检查')
              ) : check.ok ? (
                <span className="status status-ok">
                  {tr(`Same circuit, ${check.answersChecked} answers match`, `电路一致，${check.answersChecked} 个答案匹配`)}
                  {check.ownerMatches ? tr(", owned by the name's owner", '，且由名字所有者持有') : ''}
                </span>
              ) : (
                <span className="status status-danger">{check.problems.join('; ') || tr('does not match', '不匹配')}</span>
              )}
            </dd>
          </dl>

          {!data?.bound ? (
            <div className="notice notice-info">
              {tr('No payment address is bound, so there is no record to judge yet.', '尚未绑定付款地址，因此还没有可评估的付款记录。')}
            </div>
          ) : null}

          {record ? (
            <>
              <dl className="kv">
                <dt>{tr('Payments', '付款笔数')}</dt>
                <dd>{record.summary.total}</dd>
                <dt>{tr('Within the rule', '符合规则')}</dt>
                <dd>{record.summary.ok}</dd>
                <dt>{tr('Should have asked', '本应人工确认')}</dt>
                <dd>{record.summary.ask}</dd>
                <dt>{tr('Over budget', '超出预算')}</dt>
                <dd>{record.summary.over}</dd>
              </dl>
              {record.entries.length > 0 ? (
                <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {record.entries.slice(0, 10).map((entry) => (
                    <li key={`${entry.txHash}-${entry.logIndex}`} style={{ fontSize: 14 }}>
                      <span className={VERDICT_CLASS[entry.answer.verdict]}>
                        {localized(locale, VERDICT_TEXT[entry.answer.verdict], {
                          ok: '符合规则',
                          ask: '本应人工确认',
                          over: '超出每日预算',
                        }[entry.answer.verdict])}
                      </span>{' '}
                      ${entry.usd.toFixed(2)} {entry.tokenSymbol ?? ''} {tr('on', '日期')} {entry.day}，{tr('spent before it', '此前已花')} ${entry.spentBeforeUsd.toFixed(2)} ·{' '}
                      {entry.explorerUrl ? (
                        <a href={entry.explorerUrl} target="_blank" rel="noreferrer">
                          {tr('transaction', '查看交易')}
                        </a>
                      ) : (
                        <span className="mono">{entry.txHash.slice(0, 10)}…</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}

          <p className="record-sample-label" style={{ margin: 0, color: 'var(--ink-3)' }}>
            {tr(
              "Each verdict is the circuit's own answer to that payment, and anyone can ask the circuit again for free with",
              '每个结论都是电路对那笔付款的实际回答，任何人都可以用',
            )}{' '}
            <span className="mono">eval</span>{' '}
            {tr(
              '. This is a record of what happened, not a guard: the certificate does not stop a payment, and it rates nobody.',
              '免费重新验证。它只是事后记录，不是实时拦截器：证书不能阻止付款，也不评价任何人的信用。',
            )}
          </p>
        </>
      ) : null}
    </div>
  );
}
