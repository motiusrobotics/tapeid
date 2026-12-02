'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Address, Hex } from 'viem';
import { encodeFunctionData } from 'viem';
import type { AttachedCircuit } from '@tapeid/core/browser';
import {
  ApiError,
  fetchPackageTemplates,
  preparePackageCheckout,
  requestPackageQuote,
  settlePackageCheckout,
  type PackageQuoteData,
  type PackageCheckoutData,
  type PackageTemplate,
  type PublicConfig,
} from '@/lib/api';
import { savePendingCircuits, savePendingRules } from '@/lib/cardDraft';
import { WalletError, deadlineInSeconds, hasWallet } from '@/lib/wallet';
import { localized, type Locale } from '@/lib/locale';
import { useWallet } from './WalletProvider';

const CHECKOUT_ABI = [
  {
    type: 'function',
    name: 'purchase',
    stateMutability: 'payable',
    inputs: [
      {
        name: 'order',
        type: 'tuple',
        components: [
          { name: 'buyer', type: 'address' },
          { name: 'label', type: 'string' },
          { name: 'paymentToken', type: 'address' },
          { name: 'treasury', type: 'address' },
          { name: 'paymentAmount', type: 'uint256' },
          { name: 'circuitsHash', type: 'bytes32' },
          { name: 'deadline', type: 'uint256' },
        ],
      },
      { name: 'registerDeadline', type: 'uint256' },
      { name: 'registerSignature', type: 'bytes' },
      { name: 'quoteSignature', type: 'bytes' },
      {
        name: 'circuits',
        type: 'tuple[]',
        components: [
          { name: 'netlist', type: 'bytes' },
          { name: 'nIn', type: 'uint32' },
          { name: 'nOut', type: 'uint32' },
        ],
      },
    ],
    outputs: [
      { name: 'node', type: 'bytes32' },
      { name: 'circuitIds', type: 'uint256[]' },
    ],
  },
] as const;

const TEST_TOKEN_ABI = [
  {
    type: 'function',
    name: 'mint',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [],
  },
] as const;

type Phase = 'idle' | 'quoting' | 'signing' | 'approving' | 'minting' | 'settling' | 'done' | 'failed';

export function PackageBuilder({
  config,
  locale,
  initialLabel = '',
}: {
  config: PublicConfig;
  locale: Locale;
  initialLabel?: string;
}) {
  const wallet = useWallet();
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  const [templates, setTemplates] = useState<PackageTemplate[]>([]);
  const [label, setLabel] = useState(initialLabel);
  const [selected, setSelected] = useState<string[]>(['agent-spend']);
  const [budget, setBudget] = useState('100');
  const [unit, setUnit] = useState('10');
  const [payees, setPayees] = useState('');
  const [quote, setQuote] = useState<PackageQuoteData | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ fullName: string; circuitIds: string[] } | null>(null);
  const [submitted, setSubmitted] = useState<{ txHash: string; owner: string; checkout: PackageCheckoutData } | null>(null);
  const [faucetNotice, setFaucetNotice] = useState<string | null>(null);
  const [successDismissed, setSuccessDismissed] = useState(false);

  useEffect(() => {
    fetchPackageTemplates()
      .then((payload) =>
        setTemplates(payload.data.templates.filter((template) => template.template === 'agent-spend')),
      )
      .catch(() => setError(tr('The circuit catalogue could not be read. Refresh in a moment.', '无法读取电路目录，请稍后刷新页面。')));
  }, []);

  const total = useMemo(
    () =>
      templates
        .filter((template) => selected.includes(template.template))
        .reduce((sum, template) => sum + template.priceUsd, 0),
    [templates, selected],
  );
  const busy = phase === 'quoting' || phase === 'signing' || phase === 'approving' || phase === 'minting' || phase === 'settling';

  function toggle(template: string) {
    setSelected((current) =>
      current.includes(template) ? current.filter((entry) => entry !== template) : [...current, template],
    );
    setQuote(null);
    setResult(null);
  }

  async function reserve() {
    setError(null);
    setResult(null);
    if (!label.trim() || selected.length === 0) {
      setError(tr('Enter a name and choose at least one circuit.', '请输入名字，并至少选择一张电路。'));
      return;
    }
    try {
      setPhase('quoting');
      const owner =
        wallet.address ??
        (hasWallet() ? await wallet.connectWallet() : await wallet.loginWithX());
      if (!owner) throw new WalletError('NO_WALLET', tr('Connect a wallet first.', '请先连接钱包。'));
      const response = await requestPackageQuote({
        label: label.trim().toLowerCase(),
        owner,
        templates: selected,
      });
      setQuote(response.data);
      setPhase('idle');
    } catch (cause) {
      setPhase('failed');
      setError(
        cause instanceof ApiError || cause instanceof WalletError
          ? cause.message
          : tr('The package could not be reserved.', '无法预留这个身份包。'),
      );
    }
  }

  async function mint() {
    if (!quote) return;
    setError(null);
    try {
      const owner =
        wallet.address ??
        (hasWallet() ? await wallet.connectWallet() : await wallet.loginWithX());
      if (!owner) throw new WalletError('NO_WALLET', tr('Connect a wallet first.', '请先连接钱包。'));
      if (!config.features.packageCheckout) {
        setError(
          tr(
            'Atomic checkout is not configured on this deployment yet. The reservation and pricing work; no wallet transaction was requested.',
            '当前部署尚未配置原子购买。报价和定价可以使用，但没有请求钱包交易。',
          ),
        );
        return;
      }
      await wallet.switchTo(config.chain.chainId);
      if (submitted) {
        await settleSubmitted(submitted.txHash, submitted.owner, submitted.checkout);
        return;
      }
      const registerDeadline = deadlineInSeconds(20);
      setPhase('signing');
      const prepared = await preparePackageCheckout(quote.id, owner, registerDeadline);
      const checkout = prepared.data;
      const nativePayment = checkout.paymentMode === 'native';
      const registerSignature = checkout.registerTypedData
        ? await wallet.signRegister({
            domain: {
              name: checkout.registerTypedData.domain.name,
              version: checkout.registerTypedData.domain.version,
              chainId: checkout.registerTypedData.domain.chainId,
              verifyingContract: checkout.registerTypedData.domain.verifyingContract as Address,
            },
            types: {
              Register: [
                { name: 'label', type: 'string' },
                { name: 'owner', type: 'address' },
                { name: 'deadline', type: 'uint256' },
              ],
            },
            primaryType: 'Register',
            message: {
              label: checkout.registerTypedData.message.label,
              owner: checkout.registerTypedData.message.owner as Address,
              deadline: BigInt(checkout.registerTypedData.message.deadline),
            },
          })
        : '0x';

      if (!nativePayment) {
        const balance = await wallet.readErc20Balance(checkout.paymentToken as Address);
        if (balance !== null && balance < BigInt(checkout.paymentAmount)) {
          setPhase('failed');
          setError(
            tr(
              `This wallet needs ${quote.totalUsd} ${quote.currency} plus gas before it can mint the package.`,
              `这个钱包需要至少 ${quote.totalUsd} 测试 ${quote.currency} 和 Gas，才能铸造身份包。`,
            ),
          );
          return;
        }
        const allowance = await wallet.readErc20Allowance(
          checkout.paymentToken as Address,
          checkout.checkout as Address,
        );
        if (allowance === null || allowance < BigInt(checkout.paymentAmount)) {
          setPhase('approving');
          const approvalHash = await wallet.approveErc20({
            token: checkout.paymentToken as Address,
            spender: checkout.checkout as Address,
            amountBaseUnits: BigInt(checkout.paymentAmount),
          });
          const approvalReceipt = await wallet.waitForReceipt(approvalHash);
          if (approvalReceipt.status !== 'success') {
            throw new WalletError('REVERTED', tr('The token approval failed. Nothing was minted.', '代币授权失败，没有铸造任何资产。'));
          }
        }
      }

      const data = encodeFunctionData({
        abi: CHECKOUT_ABI,
        functionName: 'purchase',
        args: [
          {
            buyer: checkout.order.buyer as Address,
            label: checkout.order.label,
            paymentToken: checkout.order.paymentToken as Address,
            treasury: checkout.order.treasury as Address,
            paymentAmount: BigInt(checkout.order.paymentAmount),
            circuitsHash: checkout.order.circuitsHash,
            deadline: BigInt(checkout.order.deadline),
          },
          BigInt(checkout.registerDeadline),
          registerSignature,
          checkout.quoteSignature,
          checkout.circuits as Array<{ netlist: Hex; nIn: number; nOut: number }>,
        ],
      });

      setPhase('minting');
      const txHash = await wallet.sendPrepared({
        chainId: checkout.chainId,
        to: checkout.to as Address,
        data,
        value: checkout.value,
      });
      const receipt = await wallet.waitForReceipt(txHash);
      if (receipt.status !== 'success') {
        throw new WalletError(
          'REVERTED',
          tr('The package transaction reverted. The wallet was not charged and no asset was minted.', '身份包交易回滚，钱包没有被扣款，也没有铸造资产。'),
        );
      }

      setSubmitted({ txHash, owner, checkout });
      await settleSubmitted(txHash, owner, checkout);
    } catch (cause) {
      setPhase('failed');
      setError(
        cause instanceof ApiError || cause instanceof WalletError
          ? cause.message
          : tr('The package checkout did not complete. Check the wallet before trying again.', '身份包购买没有完成。请先检查钱包状态，再重试。'),
      );
    }
  }

  async function getTestTokens() {
    setError(null);
    setFaucetNotice(null);
    if (!config.payment) return;
    try {
      const owner =
        wallet.address ??
        (hasWallet() ? await wallet.connectWallet() : await wallet.loginWithX());
      if (!owner) throw new WalletError('NO_WALLET', tr('Connect a wallet first.', '请先连接钱包。'));
      await wallet.switchTo(config.chain.chainId);
      const hash = await wallet.sendPrepared({
        chainId: config.chain.chainId,
        to: config.payment.token as Address,
        data: encodeFunctionData({
          abi: TEST_TOKEN_ABI,
          functionName: 'mint',
          args: [owner, 1_000n * 10n ** BigInt(config.payment.tokenDecimals)],
        }),
        value: '0',
      });
      const receipt = await wallet.waitForReceipt(hash);
      if (receipt.status !== 'success') throw new WalletError('REVERTED', tr('The faucet transaction failed.', '测试币水龙头交易失败。'));
      setFaucetNotice(
        tr(
          `Added 1,000 test ${config.payment.currency} to ${owner}.`,
          `已向 ${owner} 添加 1,000 测试 ${config.payment.currency}。`,
        ),
      );
    } catch (cause) {
      setError(
        cause instanceof ApiError || cause instanceof WalletError
          ? cause.message
          : tr('Could not get test tokens.', '无法领取测试代币。'),
      );
    }
  }

  async function settleSubmitted(txHash: string, owner: string, checkout: PackageCheckoutData) {
    if (!quote) return;
    setPhase('settling');
    const settled = await settlePackageCheckout(quote.id, owner, txHash);
      const circuits: AttachedCircuit[] = quote.circuits.map((entry, index) => ({
        role: entry.role,
        template: entry.template,
        chainId: checkout.chainId,
        processor: checkout.processor.toLowerCase(),
        circuitId: settled.data.circuitIds[index] ?? '0',
        active: true,
      }));
      savePendingCircuits(quote.label, circuits);
      const paymentCircuit = circuits.find((circuit) => circuit.role === 'payment');
      if (paymentCircuit) {
        savePendingRules(quote.label, {
          template: 'agent-spend',
          chainId: checkout.chainId,
          processor: paymentCircuit.processor,
          circuitId: paymentCircuit.circuitId,
          unitUsd: Number(unit) as 1 | 10 | 100,
          dailyBudgetUsd: Number(budget),
          payees: payees
            .split(/[\s,]+/)
            .map((entry) => entry.trim().toLowerCase())
            .filter((entry) => /^0x[0-9a-f]{40}$/.test(entry)),
        });
      }
      setResult({ fullName: settled.data.fullName, circuitIds: settled.data.circuitIds });
      setSuccessDismissed(false);
      setPhase('done');
  }

  if (result) {
    const nameHref = `/name/${encodeURIComponent(quote?.label ?? '')}#owner-tools`;
    return (
      <>
        <div className="purchase-result">
          <div className="purchase-result-check" aria-hidden="true">✓</div>
          <div>
            <span className="purchase-result-kicker">{tr('Mint complete', '铸造完成')}</span>
            <h2>{result.fullName}</h2>
            <p>
              {tr(
                'The name and circuit are in your wallet. Publish the card to make the package readable by other people and AIs.',
                '名字和电路已经进入你的钱包。发布身份卡后，其他人和 AI 才能读取这个身份包。',
              )}
            </p>
            <div className="purchase-result-actions">
              <a className="btn btn-primary" href={nameHref}>
                {tr('Publish the identity card', '去发布身份卡')}
              </a>
              {submitted && config.chain.explorer ? (
                <a
                  className="btn"
                  href={`${config.chain.explorer}/tx/${submitted.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {tr('View transaction', '查看交易')}
                </a>
              ) : null}
            </div>
          </div>
        </div>
        {!successDismissed ? (
          <PurchaseSuccessDialog
            fullName={result.fullName}
            circuitCount={result.circuitIds.length}
            txHash={submitted?.txHash ?? null}
            explorer={config.chain.explorer}
            nameHref={nameHref}
            locale={locale}
            onClose={() => setSuccessDismissed(true)}
          />
        ) : null}
      </>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="panel">
        <h2 className="h2" style={{ fontSize: 28 }}>
          {tr('1. Choose a name', '1. 选择名字')}
        </h2>
        <label className="search-label" htmlFor="package-name">
          {tr('Name', '名字')}
        </label>
        <div className="search">
          <input
            id="package-name"
            className="search-input"
            value={label}
            onChange={(event) => {
              setLabel(event.target.value.toLowerCase());
              setQuote(null);
            }}
            placeholder="atlas"
          />
          <span className="search-suffix">.{config.rootName}</span>
        </div>
      </div>

      <div className="panel">
        <h2 className="h2" style={{ fontSize: 28 }}>
          {tr('2. Add circuits', '2. 添加电路')}
        </h2>
        <p className="body-2" style={{ fontSize: 15 }}>
          {tr(
            'One name can carry multiple immutable rule cards. Changing parameters later creates a new signed card version; changing logic needs a new circuit.',
            '一个名字可以挂载多张不可变规则卡。之后修改参数会生成新的签名卡片版本；修改逻辑则需要新电路。',
          )}
        </p>
        <div style={{ display: 'grid', gap: 10 }}>
          {templates.map((template) => {
            const active = selected.includes(template.template);
            return (
              <button
                key={template.template}
                type="button"
                className={`btn ${active ? 'btn-primary' : ''}`}
                aria-pressed={active}
                onClick={() => toggle(template.template)}
                style={{ textAlign: 'left', height: 'auto', padding: 16 }}
              >
                <strong>{locale === 'zh' ? template.title.zh ?? template.title.en : template.title.en}</strong> · ${template.priceUsd}
                <br />
                <span style={{ opacity: 0.86 }}>
                  {locale === 'zh' ? template.sentence.zh ?? template.sentence.en : template.sentence.en}
                </span>
                <br />
                <span className="record-sample-label" style={{ color: 'var(--ink-3)' }}>
                  {tr(
                    `${template.inputs.length} inputs · ${template.outputs.length} outputs · ${template.gates} NAND`,
                    `${template.inputs.length} 个输入 · ${template.outputs.length} 个输出 · ${template.gates} 个 NAND`,
                  )}
                </span>
              </button>
            );
          })}
        </div>
        {selected.includes('agent-spend') ? (
          <div style={{ marginTop: 18 }}>
            <h3 className="faq-q" style={{ fontSize: 18 }}>
              {tr('Payment rule settings', '付款规则设置')}
            </h3>
            <div className="field-row">
              <div>
                <label className="search-label" htmlFor="package-budget">
                  {tr('Daily budget (USD)', '每日预算（美元）')}
                </label>
                <input id="package-budget" className="field" inputMode="decimal" value={budget} onChange={(event) => setBudget(event.target.value)} />
              </div>
              <div>
                <label className="search-label" htmlFor="package-unit">
                  {tr('Counted in', '计量单位')}
                </label>
                <select id="package-unit" className="field" value={unit} onChange={(event) => setUnit(event.target.value)}>
                  <option value="1">{tr('$1 steps', '每档 1 美元')}</option>
                  <option value="10">{tr('$10 steps', '每档 10 美元')}</option>
                  <option value="100">{tr('$100 steps', '每档 100 美元')}</option>
                </select>
              </div>
            </div>
            <label className="search-label" htmlFor="package-payees">
              {tr('Payees that never need approval (one address per line)', '无需审批的收款地址（每行一个）')}
            </label>
            <textarea id="package-payees" className="field" rows={3} value={payees} onChange={(event) => setPayees(event.target.value)} placeholder="0x…" />
          </div>
        ) : null}
      </div>

      <div className="panel">
        <h2 className="h2" style={{ fontSize: 28 }}>
          {tr('3. Reserve and mint', '3. 预留并铸造')}
        </h2>
        <p className="body-2" style={{ fontSize: 15 }}>
          {config.payment?.mode === 'native' ? (
            <>
              {tr('Fixed package platform price:', '身份包固定平台价：')}{' '}
              <strong>
                {config.payment.nativePrice} {config.payment.currency}
                {config.payment.priceUsd ? ` (≈ $${config.payment.priceUsd})` : ''}
              </strong>
              .{' '}
              {tr(
                'Circuit minting and gas are added in the same wallet transaction. No token approval is needed.',
                '电路铸造费和 Gas 会在同一笔钱包交易中计入，不需要代币授权。',
              )}
            </>
          ) : (
            <>
              {tr('Circuit price for this selection:', '当前电路价格：')} <strong>${total}</strong>.{' '}
              {tr(
                'The final quote adds the name price and holds the label for 15 minutes.',
                '最终报价会加上名字价格，并锁定该名字 15 分钟。',
              )}
            </>
          )}
        </p>
        {config.payment?.mode !== 'native' &&
        config.payment &&
        [97, 31337, 11155111].includes(config.chain.chainId) ? (
          <div className="notice notice-info">
            <p style={{ marginTop: 0 }}>
              {tr(
                'This is a functional test network. The payment token is a test token with a public faucet.',
                '这是功能测试网。付款代币是带公开水龙头的测试代币。',
              )}
            </p>
            <button type="button" className="btn btn-sm" onClick={() => void getTestTokens()}>
              {tr(`Get 1,000 test ${config.payment.currency}`, `领取 1,000 测试 ${config.payment.currency}`)}
            </button>
            {faucetNotice ? <p style={{ marginBottom: 0 }}>{faucetNotice}</p> : null}
          </div>
        ) : null}
        {!quote ? (
          <button type="button" className="btn btn-primary" disabled={busy || !label || selected.length === 0} onClick={() => void reserve()}>
            {phase === 'quoting' ? tr('Reserving…', '预留中…') : tr('Reserve this package', '预留身份包')}
          </button>
        ) : (
          <div className="notice notice-info">
            <p style={{ marginTop: 0 }}>
              <strong>{quote.fullName}</strong>{' '}
              {tr(
                `held for ${quote.owner}. Price: $${quote.priceUsd}; platform payment: ${quote.totalUsd} ${quote.currency}.`,
                `已为 ${quote.owner} 预留。价格：$${quote.priceUsd}；平台付款：${quote.totalUsd} ${quote.currency}。`,
              )}
            </p>
            <p className="record-sample-label">
              {tr('Expires', '到期时间')} {new Date(quote.expiresAt).toISOString().slice(0, 16).replace('T', ' ')} UTC.
            </p>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void mint()}>
              {phase === 'signing'
                ? tr('Waiting for registration signature…', '等待注册签名…')
                : phase === 'approving'
                  ? tr('Waiting for token approval…', '等待代币授权…')
                  : phase === 'minting'
                    ? tr('Minting name and circuits…', '正在铸造名字和电路…')
                    : phase === 'settling'
                      ? tr('Verifying the receipt…', '正在验证交易回执…')
                      : tr('Mint the whole package', '铸造整个身份包')}
            </button>
          </div>
        )}
        {error ? <div className="notice notice-error">{error}</div> : null}
        {phase === 'failed' ? (
          <button type="button" className="btn" onClick={() => void mint()}>
            {tr('Retry without creating a second payment', '重试，但不会创建第二笔付款')}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function PurchaseSuccessDialog({
  fullName,
  circuitCount,
  txHash,
  explorer,
  nameHref,
  locale,
  onClose,
}: {
  fullName: string;
  circuitCount: number;
  txHash: string | null;
  explorer: string | null;
  nameHref: string;
  locale: Locale;
  onClose: () => void;
}) {
  const tr = (en: string, zh: string) => localized(locale, en, zh);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  return (
    <div
      className="success-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="success-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="purchase-success-title"
        aria-describedby="purchase-success-description"
      >
        <button
          type="button"
          className="success-dialog-close"
          aria-label={tr('Close', '关闭')}
          onClick={onClose}
        >
          ×
        </button>

        <div className="success-mark" aria-hidden="true">
          <svg viewBox="0 0 64 64" fill="none">
            <circle cx="32" cy="32" r="29" stroke="currentColor" strokeWidth="2.5" opacity=".22" />
            <path
              d="M18 33.2 27.1 42 46.5 21.8"
              stroke="currentColor"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <span className="purchase-result-kicker">{tr('Mint complete', '铸造完成')}</span>
        <h2 id="purchase-success-title">
          {tr('Your identity package is live', '你的身份包已经上链')}
        </h2>
        <p id="purchase-success-description" className="success-dialog-lede">
          {tr(
            'The name and rule circuit were created in one transaction. No token approval was needed.',
            '名字和规则电路已在同一笔交易中完成创建，不需要任何代币授权。',
          )}
        </p>

        <div className="success-name mono">{fullName}</div>

        <div className="success-stats">
          <div>
            <span>{tr('Circuits', '电路')}</span>
            <strong>{circuitCount}</strong>
          </div>
          <div>
            <span>{tr('Transactions', '交易')}</span>
            <strong>1</strong>
          </div>
          <div>
            <span>{tr('Approvals', '授权')}</span>
            <strong>0</strong>
          </div>
        </div>

        <div className="success-dialog-actions">
          <a className="btn btn-primary btn-lg" href={nameHref}>
            {tr('Publish the identity card', '去发布身份卡')}
          </a>
          <button type="button" className="btn btn-lg" onClick={onClose}>
            {tr('Stay on this page', '留在本页')}
          </button>
        </div>

        {txHash && explorer ? (
          <a className="success-tx-link" href={`${explorer}/tx/${txHash}`} target="_blank" rel="noreferrer">
            <span>{tr('Verify transaction', '核验交易')}</span>
            <span className="mono">
              {txHash.slice(0, 10)}…{txHash.slice(-8)} ↗
            </span>
          </a>
        ) : null}

        <p className="success-dialog-footnote">
          {tr(
            'The Circuit NFT is already in your wallet. Publishing the card only makes its role public and does not transfer the NFT.',
            'Circuit NFT 已经在你的钱包里。发布身份卡只会公开它的角色引用，不会转走 NFT。',
          )}
        </p>
      </div>
    </div>
  );
}
