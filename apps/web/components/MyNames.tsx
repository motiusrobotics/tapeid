'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Address } from 'viem';

import { fetchOwnedNames, type OwnedNamesData } from '@/lib/api';
import { shortAddress } from '@/lib/wallet';
import { localized, type Locale } from '@/lib/locale';
import { ExportWalletPanel } from './ExportWalletPanel';
import { useWallet } from './WalletProvider';

/**
 * "Where are my names?"
 *
 * Until this page existed the only way back to a name you had claimed was to
 * remember its label — the chain knew, but nobody could ask it. The list comes
 * from the registrar's own events, so it is the same record anyone else can
 * read, not a dashboard we maintain separately.
 */
export function MyNames({ explorer, locale }: { explorer: string | null; locale: Locale }) {
  const wallet = useWallet();
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  const [data, setData] = useState<OwnedNamesData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (owner: Address) => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchOwnedNames(owner);
      setData(payload.data);
    } catch {
      setError(tr('Could not read your names just now. Refresh and try again.', '暂时无法读取你的名字，请刷新后重试。'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (wallet.address) void load(wallet.address);
    else setData(null);
  }, [wallet.address, load]);

  const names = useMemo(() => data?.names ?? [], [data]);

  if (!wallet.address) {
    return (
      <div className="panel">
        <p className="body-2">
          {tr(
            'Connect the wallet you claimed a name with, and this page lists everything it holds — read from the chain, not from an account we keep.',
            '连接你领取名字时使用的钱包。这里列出它持有的全部名字，数据直接来自链上，不依赖平台账户。',
          )}
        </p>
        <button
          type="button"
          className="btn btn-primary"
          disabled={wallet.connecting}
          onClick={() => void wallet.connectWallet().catch(() => undefined)}
        >
          {wallet.connecting ? tr('Connecting…', '连接中…') : tr('Connect wallet', '连接钱包')}
        </button>
        {wallet.error ? <div className="notice notice-error">{wallet.error}</div> : null}
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <p className="body-2">
        {tr('Showing names held by', '正在显示该钱包持有的名字：')}{' '}
        <span className="mono">{shortAddress(wallet.address)}</span>.{' '}
        {tr(
          'Signing in proves nothing here: the list is the same one anybody could read for this address.',
          '登录不会改变结果：任何人都能读取这个地址持有的同一份列表。',
        )}
      </p>

      {loading ? <div className="notice notice-info">{tr('Reading the chain…', '正在读取链上数据…')}</div> : null}
      {error ? <div className="notice notice-error">{error}</div> : null}

      {/* X sign-in users hold their names in the Privy embedded wallet; this is
          the only way out, so it belongs right next to the list. */}
      {wallet.source === 'privy' ? (
        <ExportWalletPanel address={wallet.address} explorer={explorer} />
      ) : null}

      {!loading && names.length === 0 ? (
        <div className="panel">
          <p className="body-2" style={{ marginTop: 0 }}>
            {tr('This wallet does not hold a name yet.', '这个钱包还没有持有名字。')}
          </p>
          <Link className="btn btn-primary" href="/packages">
            {tr('Create a test identity', '创建测试身份')}
          </Link>
        </div>
      ) : null}

      {names.map((entry) => (
        <div key={entry.label} className="card" style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <strong className="mono">{entry.fullName}</strong>
          </div>
          <div className="kv">
            <span>{tr('Owner', '所有者')}</span>
            <span className="mono mono-break">{entry.owner}</span>
            {entry.txHash ? (
              <>
                <span>{tr('Registered in', '注册交易')}</span>
                <span className="mono mono-break" style={{ fontSize: 12 }}>
                  {explorer ? (
                    <a href={`${explorer}/tx/${entry.txHash}`} target="_blank" rel="noreferrer">
                      {entry.txHash}
                    </a>
                  ) : (
                    entry.txHash
                  )}
                </span>
              </>
            ) : null}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link className="btn btn-sm" href={`/name/${encodeURIComponent(entry.label)}`}>
              {tr('Open its page', '打开名字页面')}
            </Link>
            <Link className="btn btn-sm" href={`/name/${encodeURIComponent(entry.label)}`}>
              {tr('Add or edit its card', '编辑身份卡')}
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
