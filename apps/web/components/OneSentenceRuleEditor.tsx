'use client';

import { useState } from 'react';
import { ApiError, interpretPackageChange, type PackageInterpretData } from '@/lib/api';
import { localized, type Locale } from '@/lib/locale';

/**
 * Converts a bounded natural-language instruction into a reviewable change.
 * It never publishes: the owner sees the diff, applies it to the card draft and
 * still signs the resulting card.
 */
export function OneSentenceRuleEditor({
  label,
  enabled,
  locale,
  onApply,
}: {
  label: string;
  enabled: boolean;
  locale: Locale;
  onApply: (proposal: NonNullable<PackageInterpretData['proposed']>) => void;
}) {
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  const [instruction, setInstruction] = useState('');
  const [preview, setPreview] = useState<PackageInterpretData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function interpret() {
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const response = await interpretPackageChange(label, instruction);
      setPreview(response.data);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : tr('That instruction could not be interpreted.', '无法理解这条修改指令。'));
    } finally {
      setBusy(false);
    }
  }

  if (!enabled) return null;

  return (
    <div className="panel">
      <h3 className="faq-q" style={{ fontSize: 18 }}>
        {tr('Change the rule in one sentence', '用一句话修改规则')}
      </h3>
      <p className="body-2" style={{ fontSize: 14 }}>
        {tr(
          'Examples: “Set the daily budget to 200 dollars” or “Allow 0x… without asking me”. Nothing changes until you review and publish a new signed card version.',
          '例如：“把每日预算改成 200 美元”或“允许 0x…，不用问我”。在你检查并发布新的签名卡片版本之前，任何内容都不会改变。',
        )}
      </p>
      <textarea
        className="field"
        rows={2}
        value={instruction}
        onChange={(event) => setInstruction(event.target.value)}
        placeholder={tr('Set the daily budget to 200 dollars and allow 0x…', '把每日预算改成 200 美元，并允许 0x…')}
      />
      <button type="button" className="btn" disabled={busy || !instruction.trim()} onClick={() => void interpret()}>
        {busy ? tr('Preparing the diff…', '正在生成修改对比…') : tr('Preview the change', '预览修改')}
      </button>
      {error ? <div className="notice notice-error">{error}</div> : null}
      {preview ? (
        <div className="notice notice-info">
          {preview.proposed ? (
            <>
              <p style={{ marginTop: 0 }}>
                {tr('Budget:', '预算：')} ${preview.current.dailyBudgetUsd} → ${preview.proposed.dailyBudgetUsd}; {tr('payees:', '收款方：')}{' '}
                {preview.current.payees.length} → {preview.proposed.payees.length}.
              </p>
              <p className="record-sample-label">
                {preview.requiresNewCircuit
                  ? tr('This needs a new circuit.', '这项修改需要新电路。')
                  : tr('This changes signed parameters only. The circuit stays the same.', '这里只修改签名参数，电路本身不变。')}
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onApply(preview.proposed!)}
              >
                {tr('Apply this change to the card draft', '把修改应用到身份卡草稿')}
              </button>
            </>
          ) : (
            <p style={{ margin: 0 }}>
              {tr(
                'This instruction needs a new circuit; it cannot be applied as a parameter change.',
                '这条指令需要新电路，不能只作为参数修改。',
              )}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
