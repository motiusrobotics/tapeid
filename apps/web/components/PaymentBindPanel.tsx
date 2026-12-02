'use client';

import { useState } from 'react';
import { PAY_TEXT_KEY, cardTextSignaturePayload, namehash } from '@tapeid/core/browser';
import { getAddress, isAddress, type Address } from 'viem';
import { ApiError, bindPaymentAddress, type PublicConfig } from '@/lib/api';
import { localized, type Locale } from '@/lib/locale';
import { WalletError, deadlineInSeconds, signCardPayload } from '@/lib/wallet';
import { useWallet } from './WalletProvider';

type Phase = 'idle' | 'signing' | 'writing' | 'done' | 'failed';

/**
 * Bind (or unbind) the wallet address an AI pays from, so the stablecoins it
 * sends to other name owners become this name's payment stamps.
 *
 * The binding is authorised the same way a card is: the owner personal_signs a
 * 32-byte hash of (registry, node, key, value, expiry), we relay the write and
 * pay the gas. An empty address unbinds — ENS convention for clearing a record.
 */
export function PaymentBindPanel({
  config,
  locale,
  label,
  fullName,
  ownerAddress,
  boundAddress,
}: {
  config: PublicConfig;
  locale: Locale;
  label: string;
  fullName: string;
  ownerAddress: string;
  boundAddress: string | null;
}) {
  const wallet = useWallet();
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  const [address, setAddress] = useState(boundAddress ?? '');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ txHash: string; unbound: boolean } | null>(null);

  const isOwner = wallet.address?.toLowerCase() === ownerAddress.toLowerCase();
  const busy = phase === 'signing' || phase === 'writing';
  const trimmed = address.trim();
  const unbinding = trimmed === '';
  const valid = unbinding || isAddress(trimmed);

  async function submit() {
    setError(null);

    if (!unbinding && !isAddress(trimmed)) {
      setError(tr('That is not a wallet address. Paste a 0x… address, or leave it empty to unbind.', '这不是有效的钱包地址。请粘贴 0x… 地址，或留空解绑。'));
      return;
    }
    if (unbinding) {
      const confirmed = window.confirm(
        tr(
          'Unbind the payment address? The on-chain record is cleared and payment stamps stop being shown. Transfers already counted stay on chain.',
          '确定解绑付款地址吗？链上记录会被清除，之后不再显示付款印章。已经计入的转账记录仍留在链上。',
        ),
      );
      if (!confirmed) return;
    }
    if (!config.l2Registry) {
      setError(tr('The server has no registry address configured, so binding is off.', '服务器没有配置注册合约，暂时无法绑定。'));
      return;
    }

    try {
      const account = (wallet.address ?? (await wallet.connectWallet())) as Address;
      await wallet.switchTo(config.chain.chainId);

      // Sign exactly the string that will be stored: checksummed when an
      // address is given, empty when unbinding.
      const value = unbinding ? '' : getAddress(trimmed);
      const expiration = deadlineInSeconds(15);
      const payload = cardTextSignaturePayload({
        registry: config.l2Registry as Address,
        node: namehash(fullName),
        key: PAY_TEXT_KEY,
        value,
        expiration,
      });

      setPhase('signing');
      const signature = await signCardPayload(account, payload);

      setPhase('writing');
      const response = await bindPaymentAddress(label, {
        address: value,
        signer: account,
        signature,
        expiration,
      });

      setResult({ txHash: response.data.txHash, unbound: Boolean(response.data.unbound) });
      setPhase('done');
    } catch (cause) {
      setPhase('failed');
      setError(
        cause instanceof WalletError || cause instanceof ApiError
          ? cause.message
          : tr('It did not bind. Nothing was written; you can try again.', '绑定没有完成，没有写入任何内容，可以重试。'),
      );
    }
  }

  if (result) {
    const explorer = config.chain.explorer;
    return (
      <div className="panel">
        <div className="notice notice-ok">
          {result.unbound
            ? tr('The payment address is unbound and the on-chain record is cleared.', '付款地址已解绑，链上记录已清除。')
            : tr('The payment address is bound. Payments it sends from now on become stamps; payments before this moment never count.', '付款地址已绑定。从现在开始的转账会计入印章，绑定之前的转账不计。')}
        </div>
        <dl className="kv">
          <dt>{tr('Transaction', '交易')}</dt>
          <dd className="mono-break">
            {explorer ? (
              <a href={`${explorer}/tx/${result.txHash}`} target="_blank" rel="noreferrer">
                {result.txHash}
              </a>
            ) : (
              result.txHash
            )}
          </dd>
        </dl>
        <button type="button" className="btn" onClick={() => window.location.reload()}>
          {tr('Reload the page', '刷新页面')}
        </button>
      </div>
    );
  }

  if (!wallet.address) {
    return (
      <div className="panel">
        <h2 className="faq-q" style={{ fontSize: 18 }}>
          {tr('Payment address', '付款地址')}
        </h2>
        <p className="body-2" style={{ fontSize: 15 }}>
          {tr(
            "Connect the wallet that owns this name to bind a payment address. Once bound, stablecoin transfers that address sends to other name owners count as this name's payment stamps.",
            '连接名字所有者钱包后才能绑定付款地址。绑定后，该地址向其他名字所有者发送的稳定币转账会计入付款印章。',
          )}
        </p>
        <div>
          <button
            type="button"
            className="btn"
            disabled={wallet.connecting}
            onClick={async () => {
              try {
                await wallet.connectWallet();
              } catch {
                /* wallet.error carries the message */
              }
            }}
          >
            {wallet.connecting ? tr('Connecting…', '连接中…') : tr('Connect wallet', '连接钱包')}
          </button>
        </div>
        {wallet.error ? <div className="notice notice-error">{wallet.error}</div> : null}
      </div>
    );
  }

  if (!isOwner) {
    return null;
  }

  return (
    <div className="panel">
      <h2 className="faq-q" style={{ fontSize: 18 }}>
        {tr('Payment address', '付款地址')}
      </h2>
      <p className="body-2" style={{ fontSize: 15 }}>
        {tr(
          "The wallet this name's AI pays from. When payment scanning is enabled, eligible stablecoin transfers on X Layer become payment stamps — counted from binding time, with self-pays excluded. You sign, the project pays the fee.",
          '这是这个名字的 AI 实际付款使用的钱包。绑定后，它向其他 TapeID 名字所有者发送的稳定币会计入付款印章；只统计绑定之后的转账，自己付给自己不算。你签名，我们支付上链费用。',
        )}
      </p>
      {boundAddress ? (
        <p className="body-2" style={{ fontSize: 14 }}>
          {tr('Currently bound:', '当前绑定：')} <span className="mono">{boundAddress}</span>
        </p>
      ) : null}

      <label className="search-label" htmlFor="payment-address">
        {tr('Payment address (empty to unbind)', '付款地址（留空即解绑）')}
      </label>
      <input
        id="payment-address"
        className="field mono"
        value={address}
        onChange={(event) => setAddress(event.target.value)}
        placeholder="0x…"
        spellCheck={false}
      />
      {!valid ? (
        <p className="body-2" style={{ fontSize: 13, color: 'var(--danger, #b00020)' }}>
          {tr('That does not look like a wallet address.', '这看起来不是有效的钱包地址。')}
        </p>
      ) : null}
      {error ? <div className="notice notice-error">{error}</div> : null}

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          className={`btn ${unbinding ? '' : 'btn-primary'}`}
          disabled={busy || !valid}
          onClick={() => void submit()}
        >
          {phase === 'signing'
            ? tr('Waiting for your signature…', '等待钱包签名…')
            : phase === 'writing'
              ? tr('Writing to chain…', '正在写入链上…')
              : unbinding
                ? tr('Sign and unbind', '签名并解绑')
                : tr('Sign and bind', '签名并绑定')}
        </button>
        <span className="record-sample-label" style={{ color: 'var(--ink-3)' }}>
          {tr('Only transfers after binding count.', '只统计绑定之后发生的转账。')}
        </span>
      </div>
    </div>
  );
}
