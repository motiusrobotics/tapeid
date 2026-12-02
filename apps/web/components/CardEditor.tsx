'use client';

import { useEffect, useState } from 'react';
import {
  CARD_TEXT_KEY,
  cardDataUri,
  cardTextSignaturePayload,
  namehash,
  type AgentService,
  type FieldVisibility,
} from '@tapeid/core/browser';
import type { Address } from 'viem';
import { ApiError, publishCard, type PublicConfig, type RedactedCard } from '@/lib/api';
import {
  EDITABLE_FIELDS,
  FIELD_LABELS,
  buildCard,
  clearPendingCircuits,
  clearPendingRules,
  draftFromPublished,
  takePendingRules,
  takePendingCircuits,
  type CardDraft,
} from '@/lib/cardDraft';
import { defaultAvatarDataUri } from '@/lib/avatar';
import { localized, type Locale } from '@/lib/locale';
import { WalletError, deadlineInSeconds, signCardPayload } from '@/lib/wallet';
import { OneSentenceRuleEditor } from './OneSentenceRuleEditor';
import { useWallet } from './WalletProvider';

type Phase = 'idle' | 'signing' | 'publishing' | 'done' | 'failed';

const SERVICE_SUGGESTIONS = ['web', 'MCP', 'A2A', 'email', 'ENS', 'DID'];

export function CardEditor({
  config,
  locale,
  label,
  fullName,
  ownerAddress,
  published,
}: {
  config: PublicConfig;
  locale: Locale;
  label: string;
  fullName: string;
  ownerAddress: string;
  published: RedactedCard | null;
}) {
  const wallet = useWallet();
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  const [draft, setDraft] = useState<CardDraft>(() => draftFromPublished(published, label));
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [result, setResult] = useState<{ txHash: string; contentHash: string } | null>(null);

  const [rulesFromFlow, setRulesFromFlow] = useState(false);

  // A certificate just taped out on /rules arrives here to be published.
  useEffect(() => {
    const pending = takePendingRules(label);
    if (pending) {
      setDraft((prev) => ({ ...prev, rules: pending }));
      setRulesFromFlow(true);
    }
  }, [label]);

  useEffect(() => {
    const pending = takePendingCircuits(label);
    if (pending?.length) {
      setDraft((prev) => ({ ...prev, circuits: pending }));
    }
  }, [label]);

  const isOwner = wallet.address?.toLowerCase() === ownerAddress.toLowerCase();
  const busy = phase === 'signing' || phase === 'publishing';

  function update<K extends keyof CardDraft>(key: K, value: CardDraft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setProblems([]);
  }

  function setVisibility(field: (typeof EDITABLE_FIELDS)[number], value: FieldVisibility) {
    setDraft((prev) => ({ ...prev, visibility: { ...prev.visibility, [field]: value } }));
  }

  function updateService(index: number, patch: Partial<AgentService>) {
    setDraft((prev) => ({
      ...prev,
      services: prev.services.map((service, i) => (i === index ? { ...service, ...patch } : service)),
    }));
    setProblems([]);
  }

  async function publish() {
    setError(null);
    setProblems([]);

    const built = buildCard(draft, { fullName });
    if (!built.ok || !built.card) {
      setProblems(built.errors);
      return;
    }

    if (!config.l2Registry || !config.registrar) {
      setError(tr('The server has no registry address configured, so publishing is off.', '服务器没有配置注册合约，暂时无法发布。'));
      return;
    }

    try {
      const account = (wallet.address ?? (await wallet.connectWallet())) as Address;
      await wallet.switchTo(config.chain.chainId);

      // Sign exactly what will be stored: no extra round trip, no surprises.
      const value = cardDataUri(built.card);
      // A short window: the signature is only needed until the transaction
      // lands, and a stale one is worse than a re-sign.
      const expiration = deadlineInSeconds(15);
      const payload = cardTextSignaturePayload({
        registry: config.l2Registry as Address,
        node: namehash(fullName),
        key: CARD_TEXT_KEY,
        value,
        expiration,
      });

      setPhase('signing');
      const signature = await signCardPayload(account, payload);

      setPhase('publishing');
      const response = await publishCard(label, {
        card: built.card,
        expiration,
        signer: account,
        signature,
      });

      clearPendingRules(label);
      clearPendingCircuits(label);
      setResult({ txHash: response.data.txHash, contentHash: response.data.contentHash });
      setPhase('done');
    } catch (cause) {
      setPhase('failed');
      setError(
        cause instanceof WalletError || cause instanceof ApiError
          ? cause.message
          : tr('It did not publish. Try again.', '发布没有完成，请重试。'),
      );
    }
  }

  if (result) {
    const explorer = config.chain.explorer;
    return (
      <div className="panel">
        <div className="notice notice-ok">
          {tr('The public part of your card is on chain — private fields were never written.', '身份卡的公开部分已经写入链上，私有字段从未写入。')}
        </div>
        <dl className="kv">
          <dt>{tr('Content hash', '内容哈希')}</dt>
          <dd className="mono-break">{result.contentHash}</dd>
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
        <p className="body-2" style={{ fontSize: 15 }}>
          {tr(
            'Reload the page to see what everyone else sees — only the fields you marked public.',
            '刷新页面即可看到其他人看到的内容——只会显示你标记为公开的字段。',
          )}
        </p>
        <button type="button" className="btn" onClick={() => window.location.reload()}>
          {tr('Reload and look', '刷新查看')}
        </button>
      </div>
    );
  }

  if (!wallet.address) {
    return (
      <div className="panel">
        <h2 className="faq-q" style={{ fontSize: 18 }}>
          {tr('Is this your name?', '这是你的名字吗？')}
        </h2>
        <p className="body-2" style={{ fontSize: 15 }}>
          {tr(
            'Connect a wallet to write its card. You sign the card, we pay the fee, and any visitor can read it and check it for themselves.',
            '连接钱包后即可写入身份卡。你负责签名，我们支付上链费用，任何访问者都能读取并自行核验。',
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
    return (
      <div className="panel">
        <div className="notice notice-info">
          {tr('The connected wallet', '当前连接的钱包')} <span className="mono">{wallet.address}</span>{' '}
          {tr(
            'does not own this name, so this is read-only. Only a card signed by the owner takes effect — neither we nor an AI can sign in their place.',
            '不是这个名字的所有者，因此这里只能查看。只有所有者签名的身份卡才有效，平台和 AI 都不能代替所有者签名。',
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="panel">
      <h2 className="faq-q" style={{ fontSize: 18 }}>
        {tr('Edit the card', '编辑身份卡')}
      </h2>
      <p className="body-2" style={{ fontSize: 15 }}>
        {tr('Written to the ERC-8004 standard so another AI can read it directly.', '按照 ERC-8004 标准写入，其他 AI 可以直接读取。')}{' '}
        <strong>{tr('Everything is private by default — only the name and the address are visible', '所有字段默认私有，只公开名字和地址')}</strong>
        {tr(', and fields become public one switch at a time.', '；每项内容由你逐个选择是否公开。')}
        {published
          ? tr(
              ' (Fields you kept private on the published card cannot be read back; fill them in again if you want them.)',
              '（已发布卡片中保持私有的字段无法从链上读回，如仍需要请重新填写。）',
            )
          : ''}
      </p>

      <div className={rulesFromFlow ? 'notice notice-ok' : 'notice notice-info'}>
        <strong>{tr('Rule certificate:', '规则电路：')}</strong>{' '}
        {draft.rules ? (
          <>
            {tr('circuit', '电路')} <span className="mono">#{draft.rules.circuitId}</span>
            {tr(
              `, at most $${draft.rules.dailyBudgetUsd} a day, ${draft.rules.payees.length} payee${draft.rules.payees.length === 1 ? '' : 's'} on the list.`,
              `，每日最多 $${draft.rules.dailyBudgetUsd}，白名单 ${draft.rules.payees.length} 个收款方。`,
            )}{' '}
            {rulesFromFlow ? tr('Publish the card to make it public. ', '发布身份卡后即可公开。') : tr('Kept when you publish. ', '发布时会一并保留。')}
            {tr('A certificate is always public.', '规则电路始终是公开的。')}{' '}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setDraft((prev) => ({ ...prev, rules: null }));
                setRulesFromFlow(false);
              }}
            >
              {tr('Remove', '移除')}
            </button>
          </>
        ) : (
          <>
            {tr('none.', '无。')}{' '}
            <a href={`/rules?name=${encodeURIComponent(label)}`}>{tr('Tape out a spending rule', '流片一张消费规则')}</a>{' '}
            {tr('to add one.', '来添加。')}
          </>
        )}
      </div>

      {draft.circuits?.length ? (
        <div className="notice notice-info">
          <strong>{tr('Identity package:', '身份包：')}</strong>{' '}
          {tr(
            `${draft.circuits.length} circuit${draft.circuits.length === 1 ? '' : 's'} will be attached to this name: ${draft.circuits.map((circuit) => circuit.role).join(', ')}. Before publishing, the public name page cannot tell which NFT belongs to it. Publishing adds that public reference; the NFT stays in your wallet and is not charged again.`,
            `${draft.circuits.length} 张电路会挂到这个名字上：${draft.circuits.map((circuit) => circuit.role).join(', ')}。发布前，公开名字页不知道它对应哪张 NFT；发布后，别人和其他 AI 才能查到这张电路。NFT 不会转走，也不会再次收费。`,
          )}
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setDraft((prev) => ({ ...prev, circuits: null }))}
            >
              {tr('Remove package references', '移除身份包引用')}
            </button>
          </div>
        </div>
      ) : null}

      <OneSentenceRuleEditor
        label={label}
        enabled={Boolean(draft.rules)}
        locale={locale}
        onApply={(rules) => {
          setDraft((prev) => ({ ...prev, rules }));
          setRulesFromFlow(true);
          setProblems([]);
        }}
      />

      <label className="search-label" htmlFor="card-description">
        {tr('Description', '描述')}
      </label>
      <textarea
        id="card-description"
        className="field"
        rows={3}
        value={draft.description}
        onChange={(event) => update('description', event.target.value)}
        placeholder={tr('For example: wedding and landscape photography, bookings open.', '例如：婚礼与风光摄影，可预约。')}
      />
      <VisibilityPicker
        field="description"
        draft={draft}
        onChange={setVisibility}
        locale={locale}
      />

      <div className="field-row">
        <div>
          <label className="search-label" htmlFor="card-host">
            {tr('Runs on', '运行于')}
          </label>
          <input
            id="card-host"
            className="field"
            value={draft.host}
            onChange={(event) => update('host', event.target.value)}
            placeholder="Claude / Grok / ChatGPT"
          />
        </div>
        <div>
          <label className="search-label" htmlFor="card-contact">
            {tr('Contact', '联系方式')}
          </label>
          <input
            id="card-contact"
            className="field"
            value={draft.contact}
            onChange={(event) => update('contact', event.target.value)}
            placeholder="you@example.com"
          />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <VisibilityPicker field="host" draft={draft} onChange={setVisibility} locale={locale} />
        <VisibilityPicker field="contact" draft={draft} onChange={setVisibility} locale={locale} />
      </div>

      <label className="search-label" htmlFor="card-image">
        {tr('Image — required by the ERC-8004 standard', '图片——ERC-8004 标准必填')}
      </label>
      <input
        id="card-image"
        className="field"
        value={draft.image}
        onChange={(event) => update('image', event.target.value)}
        placeholder="ipfs://… or https://…"
      />
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => update('image', defaultAvatarDataUri(label))}
        >
          {tr('Use a default avatar', '使用默认头像')}
        </button>
        <span className="body-2" style={{ margin: 0, fontSize: 13, opacity: 0.8 }}>
          {tr('Generates one from the name and stores it inside the card, so it cannot break later.', '根据名字生成头像并写进身份卡，以后外部图片失效也不会坏。')}
        </span>
      </div>
      <VisibilityPicker field="image" draft={draft} onChange={setVisibility} locale={locale} />

      <label className="search-label" htmlFor="card-payout">
        {tr('Payout address (optional)', '收款地址（可选）')}
      </label>
      <input
        id="card-payout"
        className="field mono"
        value={draft.payoutAddress}
        onChange={(event) => update('payoutAddress', event.target.value)}
        placeholder="0x…"
      />
      <VisibilityPicker field="payoutAddress" draft={draft} onChange={setVisibility} locale={locale} />

      <label className="search-label" htmlFor="card-agent-id">
        {tr('External Agent ID (optional)', '外部 Agent ID（可选）')}
      </label>
      <input
        id="card-agent-id"
        className="field mono"
        value={draft.agentId ?? ''}
        onChange={(event) => update('agentId', event.target.value)}
        placeholder="atlas.ai"
      />
      <p className="record-sample-label" style={{ marginTop: 0, color: 'var(--ink-3)' }}>
        {tr(
          'For example, a Binance Agent ID. This is an owner-signed declaration; it is not externally verified by TapeID yet.',
          '例如 Binance Agent ID。这是由所有者签名的声明，TapeID 目前尚未进行外部验证。',
        )}
      </p>

      <div>
        <span className="search-label">{tr('Service endpoints', '服务端点')}</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
          {draft.services.map((service, index) => (
            <div key={index} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                className="field"
                style={{ maxWidth: 120 }}
                list="service-names"
                value={service.name}
                onChange={(event) => updateService(index, { name: event.target.value })}
                placeholder="web"
                aria-label={tr('Endpoint name', '端点名称')}
              />
              <input
                className="field"
                style={{ flex: 1, minWidth: 200 }}
                value={service.endpoint}
                onChange={(event) => updateService(index, { endpoint: event.target.value })}
                placeholder="https://…"
                aria-label={tr('Endpoint URL', '端点 URL')}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    services: prev.services.filter((_, i) => i !== index),
                  }))
                }
              >
                {tr('Remove', '移除')}
              </button>
            </div>
          ))}
          <datalist id="service-names">
            {SERVICE_SUGGESTIONS.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                setDraft((prev) => ({ ...prev, services: [...prev.services, { name: 'web', endpoint: '' }] }))
              }
            >
              {tr('Add an endpoint', '添加端点')}
            </button>
          </div>
        </div>
      </div>
      <VisibilityPicker field="services" draft={draft} onChange={setVisibility} locale={locale} />

      {problems.length > 0 ? (
        <div className="notice notice-error">
          {tr(
            'Still missing (the card is published to the ERC-8004 standard, where these are required):',
            '还缺少以下必填内容（身份卡按照 ERC-8004 标准发布）：',
          )}
          <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {error ? <div className="notice notice-error">{error}</div> : null}

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void publish()}>
          {phase === 'signing'
            ? tr('Waiting for your signature…', '等待钱包签名…')
            : phase === 'publishing'
              ? tr('Writing to chain…', '正在写入链上…')
              : tr('Sign and publish', '签名并发布')}
        </button>
        <span className="record-sample-label" style={{ color: 'var(--ink-3)' }}>
          {tr('We pay the fee; you sign once.', '我们支付上链费用，你只需签名一次。')}
        </span>
      </div>
    </div>
  );
}

function VisibilityPicker({
  field,
  draft,
  onChange,
  locale,
}: {
  field: (typeof EDITABLE_FIELDS)[number];
  draft: CardDraft;
  onChange: (field: (typeof EDITABLE_FIELDS)[number], value: FieldVisibility) => void;
  locale: Locale;
}) {
  const current = draft.visibility[field] ?? 'private';
  const fieldLabels: Record<string, string> = {
    description: localized(locale, 'Description', '描述'),
    image: localized(locale, 'Image', '图片'),
    services: localized(locale, 'Service endpoints', '服务端点'),
    host: localized(locale, 'Runs on', '运行于'),
    contact: localized(locale, 'Contact', '联系方式'),
    payoutAddress: localized(locale, 'Payout address', '收款地址'),
  };
  const visibilityLabels: Record<FieldVisibility, string> = {
    public: localized(locale, 'Public', '公开'),
    'certified-only': localized(locale, 'Certified parties only', '仅认证方可见'),
    private: localized(locale, 'Private', '私有'),
  };
  return (
    <div className="visibility-row">
      <span className="record-sample-label" style={{ color: 'var(--ink-3)' }}>
        {fieldLabels[field] ?? FIELD_LABELS[field]}:
      </span>
      {(['public', 'certified-only', 'private'] as FieldVisibility[]).map((option) => (
        <button
          key={option}
          type="button"
          className={`chip ${current === option ? 'chip-active' : ''}`}
          aria-pressed={current === option}
          onClick={() => onChange(field, option)}
        >
          {visibilityLabels[option]}
        </button>
      ))}
    </div>
  );
}
