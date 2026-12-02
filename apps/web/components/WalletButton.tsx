'use client';

import { useWallet } from './WalletProvider';
import { shortAddress } from '@/lib/wallet';
import { localized, type Locale } from '@/lib/locale';

export function WalletButton({ expectedChainIds, locale }: { expectedChainIds: number[]; locale: Locale }) {
  const { address, chainId, connecting, error, source, xHandle, privyEnabled, connectWallet, loginWithX, disconnect, clearError } = useWallet();
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  // A page may be usable from more than one network: the name page edits the card
  // on the L2 and sets the primary name on mainnet. Only warn when the wallet is
  // on neither. An embedded wallet only signs, so it is never "wrong".
  const wrongChain =
    source === 'injected' && Boolean(address) && chainId !== null && !expectedChainIds.includes(chainId);

  if (address) {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        {wrongChain ? (
          <span className="status-warn" style={{ fontSize: 13 }}>
            {tr('Wrong network', '网络错误')}
          </span>
        ) : null}
        <button
          type="button"
          className="btn btn-sm"
          onClick={disconnect}
          title={
            source === 'privy'
              ? tr('Sign out (your on-chain names are unaffected)', '退出登录（不会影响链上名字）')
              : tr('Disconnect (your on-chain names are unaffected)', '断开钱包（不会影响链上名字）')
          }
        >
          <span className="mono">{xHandle && source === 'privy' ? `@${xHandle}` : shortAddress(address)}</span>
        </button>
      </span>
    );
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      {privyEnabled ? (
        <button
          type="button"
          className="btn"
          disabled={connecting}
          onClick={() => {
            clearError();
            void loginWithX();
          }}
          title={error ?? tr('Sign in with X — a wallet is created for you', '使用 X 登录，系统会为你创建钱包')}
        >
          {connecting ? tr('Signing in…', '登录中…') : tr('Continue with X', '使用 X 继续')}
        </button>
      ) : null}
      <button
        type="button"
        className="btn"
        disabled={connecting}
        onClick={async () => {
          clearError();
          try {
            await connectWallet();
          } catch {
            // The provider already stored a readable message.
          }
        }}
        title={error ?? tr('Connect a browser wallet', '连接浏览器钱包')}
      >
        {connecting ? tr('Connecting…', '连接中…') : tr('Connect wallet', '连接钱包')}
      </button>
    </span>
  );
}
