'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ApiError, checkAvailability, type PublicConfig } from '@/lib/api';
import { resolveAvailability, type AvailabilityView } from '@/lib/availability';
import { localized, type Locale } from '@/lib/locale';
import { AgentTown } from './AgentTown';
import { CardMock } from './CardMock';
import { useWallet } from './WalletProvider';

type SearchStatus =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'result'; view: AvailabilityView }
  | { kind: 'error'; message: string };

/**
 * The hero is one client component because the card mockup follows whatever the
 * visitor is searching for — the design drives both from the same `display`
 * value. Everything it renders is still server-rendered on first paint.
 */
export function HeroSection({ config, locale }: { config: PublicConfig; locale: Locale }) {
  // The lookup carries the visitor's identity when they have one, so an
  // invited X user sees "available, free" for a 3–4 character name here too,
  // not just on the claim page.
  const wallet = useWallet();
  const testnetLive = config.chain.chainId === 196 && Boolean(config.l2Registry && config.registrar);
  const networkName = config.chain.chainId === 196 ? 'X Layer' : 'X Layer deployment';
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  const [query, setQuery] = useState('');
  const [display, setDisplay] = useState(config.exampleLabel);
  const [status, setStatus] = useState<SearchStatus>({ kind: 'idle' });
  // What the last run answered for, so typing does not re-ask the same question.
  const answeredFor = useRef<string | null>(null);

  async function run(raw: string) {
    const value = raw.trim();
    if (!value) {
      setStatus({ kind: 'idle' });
      return;
    }
    setStatus({ kind: 'loading' });
    answeredFor.current = value;
    try {
      const payload = await checkAvailability(
        value,
        wallet.address ?? undefined,
        undefined,
        wallet.xHandle ?? undefined,
      );
      setDisplay(payload.data?.label ?? value);
      setStatus({ kind: 'result', view: resolveAvailability(payload, value) });
    } catch (error) {
      setStatus({
        kind: 'error',
        message:
          error instanceof ApiError
            ? error.message
            : tr('The lookup failed. Try again in a moment.', '查询失败，请稍后再试。'),
      });
    }
  }

  // Identity can arrive after the first lookup (Privy loads async), and it
  // changes the answer for short names — let the query re-run for it.
  useEffect(() => {
    answeredFor.current = null;
  }, [wallet.address, wallet.xHandle]);

  /**
   * Check while the visitor types.
   *
   * Waiting for Enter is one decision too many for the first thing anyone does
   * here, and the answer is cheap: a lookup that is already rate limited and
   * cached. The pause is long enough that a fast typist makes one request rather
   * than eight.
   */
  useEffect(() => {
    const value = query.trim();
    if (value.length < 2 || answeredFor.current === value) return;
    const timer = setTimeout(() => {
      void run(value);
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, wallet.address, wallet.xHandle]);

  return (
    <section className="hero" id="top">
      <div className="hero-copy">
        <h1 className="h1">
          {tr('A wallet gives AI hands.', '钱包给 AI 一双手。')}
          <br />
          {tr('TapeID gives it limits.', 'TapeID 给它底线。')}
        </h1>
        <p className="lede">
          {testnetLive ? (
            <>
              {tr(
                `TapeID is live on ${networkName}. Claim a free identity with the public Guard circuit, or add a Circuit NFT you own. Free claims require a verified X activation.`,
                `TapeID 已在 ${networkName} 上线。你可以领取使用公共 Guard 电路的免费身份，或添加一张归自己所有的 Circuit NFT。免费领取需要完成 X 激活。`,
              )}
            </>
          ) : (
            <>
              {tr(
                'Agent ID names it. The wallet funds it. TapeID gives it a rulebook anyone can read, a decision anyone can replay and a boundary that cannot be quietly changed.',
                'Agent ID 给它名字，钱包给它资金，TapeID 给它一份人人能读的规则、一个可以重放的决策，以及一道不能被悄悄改掉的底线。',
              )}
            </>
          )}
        </p>

        <div className="hero-actions">
          <Link className="btn btn-primary btn-lg" href="/claim">
            {testnetLive
              ? tr('Claim a free identity', '免费领取身份')
              : tr('Build an identity package', '创建身份包')}
          </Link>
          <Link className="btn" href="/packages">
            {testnetLive ? tr('Build an identity package', '创建身份包') : tr('Claim a name', '领取名字')}
          </Link>
        </div>

        {testnetLive ? (
          <div className="testnet-meta" aria-label="Active test network">
            <span className="network-pill">
              <span className="network-dot" aria-hidden="true" />
              {networkName} · chain {config.chain.chainId}
            </span>
            <span>{tr('Free name · owner pays gas · $9 own-circuit upgrade', '名字免费 · 用户自付 gas · $9 独立电路升级')}</span>
            <span>{tr('X activation required', '需要 X 激活')}</span>
          </div>
        ) : null}

        <div className="search-block">
          <label className="search-label" htmlFor="name-search">
            {tr('Check a name', '查询名字')}
          </label>
          <div className="search">
            <input
              id="name-search"
              className="search-input"
              type="text"
              autoComplete="off"
              spellCheck={false}
              placeholder={tr('Type a name, for example atlas', '输入名字，例如 atlas')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void run(query);
              }}
            />
            <span className="search-suffix">.{config.rootName}</span>
            <button
              type="button"
              className="search-button"
              disabled={status.kind === 'loading'}
              onClick={() => void run(query)}
            >
              {status.kind === 'loading' ? tr('Checking', '查询中') : tr('Check', '查询')}
            </button>
          </div>

          <div className="status" aria-live="polite">
            <StatusLine
              status={status}
              config={config}
              locale={locale}
              signedIn={Boolean(wallet.address)}
              onPick={(next) => {
                setQuery(next);
                void run(next);
              }}
            />
          </div>
        </div>
      </div>

      <div className="hero-visual">
        <AgentTown />
        <CardMock label={display} rootName={config.rootName} />
      </div>
    </section>
  );
}

function StatusLine({
  status,
  config,
  locale,
  onPick,
  signedIn,
}: {
  status: SearchStatus;
  config: PublicConfig;
  locale: Locale;
  onPick: (next: string) => void;
  signedIn: boolean;
}) {
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  if (status.kind === 'idle') {
    return (
      <span className="status-idle">
        {tr(
          `Search a name, then mint it with one or more circuits on ${config.chain.name}.`,
          `先查询名字，然后在 ${config.chain.name} 上把它和一张或多张电路一起铸造。`,
        )}
      </span>
    );
  }
  if (status.kind === 'loading') {
    return <span className="status-idle">{tr('Checking…', '查询中…')}</span>;
  }
  if (status.kind === 'error') {
    return <span className="status-danger">{status.message}</span>;
  }

  const view = status.view;
  switch (view.kind) {
    case 'available':
      return (
        <>
          <span className="status-ok">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path
                d="M3.5 9.5l3.5 3.5 7.5-8"
                stroke="var(--success)"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {tr(
              `${view.label}.${config.rootName} is available on ${config.chain.name}.`,
              `${view.label}.${config.rootName} 在 ${config.chain.name} 上可用。`,
            )}
          </span>
          <Link
            className="status-link"
            href={
              config.features.packageCheckout
                ? `/packages?label=${encodeURIComponent(view.label)}`
                : `/claim?label=${encodeURIComponent(view.label)}`
            }
          >
            {config.features.packageCheckout
              ? tr('Build a test package', '创建测试身份包')
              : signedIn
                ? tr('Claim it', '领取')
                : tr('Connect a wallet to claim it', '连接钱包后领取')}
          </Link>
          {view.invited ? (
            <span className="status-note">
              {tr('Local preview only; no gas is paid and no name is issued.', '仅本地预览；不支付 Gas，也不会发行名字。')}
            </span>
          ) : signedIn ? (
            <span className="status-note">
              {tr(
                'Testnet mode: the package builder can mint this name on chain with test assets.',
                '测试网模式：身份包页面可以使用测试资产把这个名字铸造上链。',
              )}
            </span>
          ) : (
            <span className="status-note">
              {tr(`Connect a wallet to continue on ${config.chain.name}.`, `连接钱包后在 ${config.chain.name} 上继续。`)}
            </span>
          )}
        </>
      );

    case 'taken':
      return (
        <>
          <span className="status-taken">
            {tr(`${view.label}.${config.rootName} is taken.`, `${view.label}.${config.rootName} 已被使用。`)}
          </span>
          <Link className="status-link" href={`/name/${encodeURIComponent(view.label)}`}>
            {tr('See its page', '查看名字页面')}
          </Link>
          {view.suggestions.length > 0 ? (
            <span className="suggestions">
              {tr('Try:', '试试：')}
              {view.suggestions.map((candidate) => (
                <button
                  key={candidate}
                  type="button"
                  className="chip"
                  onClick={() => onPick(candidate)}
                >
                  {candidate}
                </button>
              ))}
            </span>
          ) : null}
        </>
      );

    case 'premium':
      return (
        <span className="status-warn">
          {tr(`${view.label} is short enough to be a premium name.`, `${view.label} 长度较短，属于高级名字。`)}{' '}
          {config.features.premiumPurchase
            ? tr('It can be bought.', '可以直接购买。')
            : tr('Premium names are not on sale yet.', '高级名字暂未开放购买。')}
        </span>
      );

    case 'reserved':
      return (
        <>
          <span className="status-danger">
            {tr(`${view.label} is reserved and cannot be registered.`, `${view.label} 已被保留，不能注册。`)}
          </span>
          {view.appealable ? (
            <a className="status-link" href={`mailto:${config.supportEmail}`}>
              {tr('If this is your brand, you can apply for it', '如果这是你的品牌，可以申请')}
            </a>
          ) : null}
        </>
      );

    case 'invalid':
    case 'unavailable':
      return <span className="status-danger">{view.message}</span>;
  }
}
