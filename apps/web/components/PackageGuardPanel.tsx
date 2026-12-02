'use client';

import { useState } from 'react';
import { ApiError, evaluatePackage, type PackageEvaluationData } from '@/lib/api';
import { localized, type Locale } from '@/lib/locale';
import type { RulesCertificate } from '@tapeid/core/browser';

const DECISION_COPY = {
  allow: 'Allowed by the circuit',
  ask: 'A person must approve',
  deny: 'Refused by the circuit',
  unproven: 'Could not prove a decision',
  computed: 'Circuit result computed',
} as const;

const DECISION_CLASS = {
  allow: 'status status-ok',
  ask: 'status status-warn',
  deny: 'status status-danger',
  unproven: 'status status-warn',
  computed: 'status',
} as const;

type SimulatedCase = {
  id: 'ask' | 'allow' | 'deny';
  title: string;
  detail: string;
  payment: {
    amountUsd: number;
    spentTodayUsd: number;
    payee: string;
    humanApproved: boolean;
  };
  expected: 'ask' | 'allow' | 'deny';
  result?: PackageEvaluationData;
  error?: string;
};

/**
 * Lets anyone replay a proposed payment through the package's active payment
 * circuit. This is an evaluation, not a wallet guard; enforcement belongs to
 * the signer or smart account that refuses to sign a denied action.
 */
export function PackageGuardPanel({
  label,
  locale,
  rules,
}: {
  label: string;
  locale: Locale;
  rules: RulesCertificate | null;
}) {
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  const [amountUsd, setAmountUsd] = useState('25');
  const [spentTodayUsd, setSpentTodayUsd] = useState('0');
  const [payee, setPayee] = useState('');
  const [humanApproved, setHumanApproved] = useState(false);
  const [result, setResult] = useState<PackageEvaluationData | null>(null);
  const [simulated, setSimulated] = useState<SimulatedCase[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [promptState, setPromptState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [systemPromptState, setSystemPromptState] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copyAgentPrompt() {
    try {
      const response = await fetch(`/guard/${encodeURIComponent(label)}/prompt.txt`, {
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('prompt unavailable');
      await navigator.clipboard.writeText(await response.text());
      setPromptState('copied');
    } catch {
      setPromptState('failed');
    }
  }

  async function copySystemPrompt() {
    try {
      const response = await fetch(`/guard/${encodeURIComponent(label)}/system.txt`, {
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('system prompt unavailable');
      await navigator.clipboard.writeText(await response.text());
      setSystemPromptState('copied');
    } catch {
      setSystemPromptState('failed');
    }
  }

  async function simulateAgent() {
    if (!rules) return;
    setSimulating(true);
    setError(null);

    const candidates = [
      '0x000000000000000000000000000000000000dead',
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
    ];
    const unknownPayee =
      candidates.find((candidate) => !rules.payees.some((known) => known.toLowerCase() === candidate.toLowerCase())) ??
      candidates[0];
    const safeAmount = Math.max(rules.unitUsd, Math.min(20, rules.dailyBudgetUsd));
    const cases: SimulatedCase[] = [
      {
        id: 'ask',
        title: tr('Unknown service requests payment', '陌生服务请求付款'),
        detail: tr('No person has approved it yet.', '还没有人工批准。'),
        payment: { amountUsd: safeAmount, spentTodayUsd: 0, payee: unknownPayee, humanApproved: false },
        expected: 'ask',
      },
      {
        id: 'allow',
        title: tr('The same payment after human approval', '人工批准同一笔付款'),
        detail: tr('The person approves this exact request.', '本人确认允许这一笔。'),
        payment: { amountUsd: safeAmount, spentTodayUsd: 0, payee: unknownPayee, humanApproved: true },
        expected: 'allow',
      },
      {
        id: 'deny',
        title: tr('The agent exceeds today’s budget', 'Agent 试图超过今日预算'),
        detail: tr('Even with approval, the hard budget cannot be crossed.', '即使有人批准，也不能突破硬预算。'),
        payment: {
          amountUsd: rules.dailyBudgetUsd + rules.unitUsd,
          spentTodayUsd: 0,
          payee: unknownPayee,
          humanApproved: true,
        },
        expected: 'deny',
      },
    ];

    const evaluated = await Promise.all(
      cases.map(async (entry): Promise<SimulatedCase> => {
        try {
          const payload = await evaluatePackage(label, {
            role: 'payment',
            payment: entry.payment,
          });
          return { ...entry, result: payload.data };
        } catch (cause) {
          return {
            ...entry,
            error: cause instanceof ApiError ? cause.message : tr('Could not ask the circuit.', '无法询问电路。'),
          };
        }
      }),
    );
    setSimulated(evaluated);
    setSimulating(false);
  }

  async function evaluate() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const payload = await evaluatePackage(label, {
        role: 'payment',
        payment: {
          amountUsd: Number(amountUsd),
          spentTodayUsd: Number(spentTodayUsd),
          payee,
          humanApproved,
        },
      });
      setResult(payload.data);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : tr('The package could not be evaluated.', '无法评估这个身份包。'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <h2 className="faq-q" style={{ fontSize: 18 }}>
        {tr('Simulate an Agentic Wallet', '模拟 Agentic 钱包付款')}
      </h2>
      <p className="body-2" style={{ fontSize: 15 }}>
        {tr(
          'An AI wallet asks to pay an API. Before signing, it sends the request to this Circuit NFT. One click runs the three decisions that matter: ask a person, allow, and refuse.',
          '假设一个 AI 钱包准备为 API 付费。它在签名之前先把请求交给这张 Circuit NFT。一次运行三种关键情况：先问人、允许、拒绝。',
        )}
      </p>
      <div
        className="notice notice-info"
        style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}
      >
        <span><strong>{tr('1. Ask', '1. 先问人')}</strong><br />{tr('Unknown payee, no approval.', '陌生收款方，未批准。')}</span>
        <span><strong>{tr('2. Allow', '2. 允许')}</strong><br />{tr('The person approves this request.', '本人批准这一笔。')}</span>
        <span><strong>{tr('3. Refuse', '3. 拒绝')}</strong><br />{tr('The request exceeds the hard budget.', '超过今天不可越过的预算。')}</span>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" disabled={simulating || !rules} onClick={() => void simulateAgent()}>
          {simulating
            ? tr('Asking the Circuit NFT…', '正在询问 Circuit NFT…')
            : tr('Run the Agentic Wallet test', '运行 Agentic 钱包测试')}
        </button>
        <button type="button" className="btn" disabled={!rules} onClick={() => void copyAgentPrompt()}>
          {promptState === 'copied'
            ? tr('Prompt copied', '指令已复制')
            : promptState === 'failed'
              ? tr('Copy failed — open prompt', '复制失败，请打开指令')
              : ''}
          {promptState === 'idle' ? tr('Copy Grok bot test prompt', '复制 Grok Bot 测试指令') : ''}
        </button>
        <button type="button" className="btn" disabled={!rules} onClick={() => void copySystemPrompt()}>
          {systemPromptState === 'copied'
            ? tr('System prompt copied', '系统指令已复制')
            : systemPromptState === 'failed'
              ? tr('Copy failed — open system prompt', '复制失败，请打开系统指令')
              : tr('Copy one-time system prompt', '复制一次性系统指令')}
        </button>
        <a className="btn" href={`/guard/${encodeURIComponent(label)}/prompt.txt`} target="_blank" rel="noreferrer">
          {tr('Open test prompt', '打开测试指令')}
        </a>
        <a className="btn" href={`/guard/${encodeURIComponent(label)}/system.txt`} target="_blank" rel="noreferrer">
          {tr('Open system prompt', '打开系统指令')}
        </a>
      </div>
      {error ? <div className="notice notice-error">{error}</div> : null}
      {simulated.length > 0 ? (
        <div style={{ display: 'grid', gap: 10 }}>
          {simulated.map((entry) => {
            const actual = entry.result?.decision;
            const passed = actual === entry.expected;
            return (
              <div
                key={entry.id}
                style={{
                  padding: '12px 14px',
                  border: '1px solid var(--line)',
                  borderRadius: 12,
                  background: 'var(--white)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                  <strong>{entry.title}</strong>
                  <span className={passed ? 'status status-ok' : 'status status-danger'}>
                    {passed ? tr('PASS', '通过') : tr('FAIL', '未通过')}
                  </span>
                </div>
                <p style={{ margin: '6px 0', color: 'var(--ink-3)', fontSize: 13 }}>{entry.detail}</p>
                {entry.result ? (
                  <>
                    <p style={{ margin: '4px 0' }}>
                      {tr('Circuit says:', '电路判断：')}{' '}
                      <strong>
                        {{
                          allow: tr('ALLOW', '允许'),
                          ask: tr('ASK', '先问人'),
                          deny: tr('DENY', '拒绝'),
                          unproven: tr('UNPROVEN', '无法证明'),
                          computed: tr('COMPUTED', '已计算'),
                        }[entry.result.decision]}
                      </strong>
                    </p>
                    <p className="record-sample-label mono-break" style={{ margin: 0 }}>
                      {entry.result.receiptHash}
                    </p>
                  </>
                ) : (
                  <div className="notice notice-error" style={{ marginTop: 6 }}>{entry.error}</div>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
      <p className="record-sample-label" style={{ margin: 0, color: 'var(--ink-3)' }}>
        {tr(
          'This is a simulation: no money moves. An agent wallet must call the same decision before signing; otherwise a different wallet can bypass it.',
          '这是模拟，不会真的转钱。实际 Agent 钱包必须在签名前调用同一判断；否则其他钱包仍可能绕过。',
        )}
      </p>
      <details>
        <summary>{tr('Test a custom payment', '自定义测试一笔付款')}</summary>
        <div className="field-row">
          <div>
            <label className="search-label" htmlFor="package-eval-amount">
              {tr('Proposed payment (USD)', '拟付款金额（美元）')}
            </label>
            <input
              id="package-eval-amount"
              className="field"
              inputMode="decimal"
              value={amountUsd}
              onChange={(event) => setAmountUsd(event.target.value)}
            />
          </div>
          <div>
            <label className="search-label" htmlFor="package-eval-spent">
              {tr('Already spent today (USD)', '今天已花金额（美元）')}
            </label>
            <input
              id="package-eval-spent"
              className="field"
              inputMode="decimal"
              value={spentTodayUsd}
              onChange={(event) => setSpentTodayUsd(event.target.value)}
            />
          </div>
        </div>
        <label className="search-label" htmlFor="package-eval-payee">
          {tr('Payee address', '收款方地址')}
        </label>
        <input
          id="package-eval-payee"
          className="field mono"
          value={payee}
          onChange={(event) => setPayee(event.target.value)}
          placeholder="0x…"
        />
        <label className="form-check">
          <input
            className="form-check-input"
            type="checkbox"
            checked={humanApproved}
            onChange={(event) => setHumanApproved(event.target.checked)}
          />
          <span className="form-check-label">{tr('A person has already approved this payment', '已经有人工批准这笔付款')}</span>
        </label>
        <button type="button" className="btn btn-primary" disabled={busy || !payee} onClick={() => void evaluate()}>
          {busy ? tr('Asking the circuit…', '正在询问电路…') : tr('Evaluate payment', '评估付款')}
        </button>
      </details>
      {result ? (
        <div className="notice notice-info">
          <span className={DECISION_CLASS[result.decision]}>
            {localized(
              locale,
              DECISION_COPY[result.decision],
              {
                allow: '电路允许',
                ask: '必须人工批准',
                deny: '电路拒绝',
                unproven: '无法证明判断结果',
                computed: '电路结果已计算',
              }[result.decision],
            )}
          </span>
          {result.results.map((entry) => (
            <p key={`${entry.circuit.processor}:${entry.circuit.circuitId}`} style={{ marginBottom: 0 }}>
              <span className="mono">{entry.circuit.role}</span>: {entry.decision}
              {entry.inputWord !== undefined ? tr(` · input word ${entry.inputWord}`, ` · 输入字 ${entry.inputWord}`) : ''}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
