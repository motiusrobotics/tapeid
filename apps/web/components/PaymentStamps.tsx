'use client';

import { useEffect, useState } from 'react';
import { ApiError, fetchPassport, type PassportData } from '@/lib/api';
import { localized, type Locale } from '@/lib/locale';

/**
 * The public payment-stamps panel on a name page.
 *
 * The full passport is read from the browser (see fetchPassport for why), so
 * the panel opens with the summary the name page already had — bound, count,
 * band — and fills in the stats, proofs and the published counting rules once
 * the passport endpoint answers.
 *
 * What this panel may never say: that stamps measure trust or
 * creditworthiness. They count transfers; that is all they count.
 */
export function PaymentStamps({
  label,
  summary,
  locale,
}: {
  label: string;
  summary?: { bound: boolean; count: number | null; band: number | null } | null;
  locale: Locale;
}) {
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  const [data, setData] = useState<PassportData | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'unavailable' | 'off'>('loading');

  useEffect(() => {
    let cancelled = false;
    fetchPassport(label)
      .then((payload) => {
        if (cancelled) return;
        setData(payload.data);
        setState('ok');
      })
      .catch((error) => {
        if (cancelled) return;
        // 503 NOT_ENABLED is the API saying the feature is switched off in
        // config; anything else is a transient failure and gets a quieter answer.
        setState(error instanceof ApiError && error.code === 'NOT_ENABLED' ? 'off' : 'unavailable');
      });
    return () => {
      cancelled = true;
    };
  }, [label]);

  if (state === 'off') return null;

  return (
    <div className="panel">
      <h2 className="faq-q" style={{ fontSize: 18 }}>
        {tr('Payment stamps', '付款记录印章')}
      </h2>

      {state === 'loading' && !summary ? (
        <p className="body-2" style={{ fontSize: 15 }}>
          {tr('Reading the payment passport…', '正在读取付款通行证…')}
        </p>
      ) : null}

      {state === 'unavailable' ? (
        <div className="notice notice-info">
          {tr(
            'The payment passport could not be read just now. Refresh in a moment — we do not guess.',
            '暂时无法读取付款通行证，请稍后刷新；我们不会猜测数据。',
          )}
        </div>
      ) : null}

      {state === 'loading' && summary ? <SummaryLine summary={summary} locale={locale} /> : null}

      {data && !data.bound ? (
        <div className="notice notice-info">
          {data.everBound
            ? tr('A payment address was bound before and has been unbound; no stamps are shown now.', '此前绑定过付款地址，但现在已解绑，因此暂不显示印章。')
            : tr('No payment address is bound to this name, so there are no payment stamps yet.', '这个名字尚未绑定付款地址，因此还没有付款记录印章。')}
        </div>
      ) : null}

      {data?.bound && data.stats ? (
        <>
          <dl className="kv">
            <dt>{tr('Stamps', '印章数量')}</dt>
            <dd>
              {tr(`${data.stats.count} transfer${data.stats.count === 1 ? '' : 's'}`, `${data.stats.count} 笔转账`)} · {tr('band', '档位')}{' '}
              {data.stats.band + 1} of {data.rules.cumulativeBandsUsd.length + 1}
            </dd>
            <dt>{tr('Total sent', '累计转出')}</dt>
            <dd>${data.stats.totalUsd.toFixed(2)}</dd>
            <dt>{tr('Counterparties', '交易对手')}</dt>
            <dd>{data.stats.counterparties}</dd>
            <dt>{tr('Chains', '链')}</dt>
            <dd>{data.stats.chains.join(', ')}</dd>
          </dl>

          {data.proofs.length > 0 ? (
            <div>
              <div className="record-sample-label" style={{ color: 'var(--ink-3)' }}>
                {tr('Recent counted transfers — each links to the chain', '最近计入的转账，每笔都可查看链上记录')}
              </div>
              <ul
                style={{
                  margin: '8px 0 0',
                  padding: 0,
                  listStyle: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                {data.proofs.map((proof) => (
                  <li key={`${proof.chainId}-${proof.txHash}-${proof.logIndex}`} style={{ fontSize: 14 }}>
                    <span className="mono">${proof.usd.toFixed(2)}</span>
                    {' → '}
                    <span className="mono">{`${proof.to.slice(0, 8)}…${proof.to.slice(-6)}`}</span>
                    {tr(' on chain ', ' · 链 ')}
                    <span className="mono">{proof.chainId}</span>
                    {' · '}
                    {proof.explorerUrl ? (
                      <a href={proof.explorerUrl} target="_blank" rel="noreferrer">
                        {tr('view', '查看')}
                      </a>
                    ) : (
                      <span className="mono-break">{proof.txHash}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {data.stale ? (
            <div className="notice notice-warn">
              {tr(
                'These numbers are the last good read; a fresh one is being retried in the background.',
                '当前显示的是最近一次成功读取的数据，系统正在后台重新读取。',
              )}
            </div>
          ) : null}
        </>
      ) : null}

      <p className="body-2" style={{ fontSize: 13, opacity: 0.8, marginBottom: 0 }}>
        {tr(
          `Stamps count stablecoin transfers (${data?.rules.chains.map((c) => c.tokenSymbol).join(' / ') ?? 'USDT / USDC'}) this name's bound payment address has sent to other TapeID name owners since it was bound — self-pays are excluded, each counterparty counts at most ${data?.rules.perCounterpartyPerDayCap ?? 3} per day, and transfers under $${data?.rules.minTransferUsd ?? 0.01} never count. What they prove: on-chain payment activity, with a link to every counted transfer. What they do not prove: quality, honesty or creditworthiness. A payment record, nothing more.`,
          `印章只统计这个名字绑定的付款地址自绑定以来，向其他 TapeID 名字所有者发送的稳定币转账（${data?.rules.chains.map((c) => c.tokenSymbol).join(' / ') ?? 'USDT / USDC'}）。自己付给自己不算；每个交易对手每天最多计 ${data?.rules.perCounterpartyPerDayCap ?? 3} 笔；低于 $${data?.rules.minTransferUsd ?? 0.01} 的转账不计。它只能证明链上付款活动，每笔都有链接；不能证明质量、诚信或信用。它只是付款记录。`,
        )}
      </p>
    </div>
  );
}

function SummaryLine({
  summary,
  locale,
}: {
  summary: { bound: boolean; count: number | null; band: number | null };
  locale: Locale;
}) {
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  if (!summary.bound) {
    return (
      <div className="notice notice-info">{tr('No payment address is bound to this name yet.', '这个名字还没有绑定付款地址。')}</div>
    );
  }
  return (
    <p className="body-2" style={{ fontSize: 15 }}>
      {tr(
        `${summary.count} counted transfer${summary.count === 1 ? '' : 's'} · band ${(summary.band ?? 0) + 1}`,
        `${summary.count} 笔计入转账 · 第 ${(summary.band ?? 0) + 1} 档`,
      )}
    </p>
  );
}
