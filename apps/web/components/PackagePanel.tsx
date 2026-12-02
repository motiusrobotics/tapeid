import type { TapeIDPackage } from '@tapeid/core/browser';
import { localized, type Locale } from '@/lib/locale';

/**
 * Read-only view of the circuits that belong to one identity package.
 *
 * The list is derived from the owner-signed card. A malformed package is
 * omitted by the API rather than partially rendered as if it were valid.
 */
export function PackagePanel({ pack, locale }: { pack: TapeIDPackage | null; locale: Locale }) {
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  return (
    <div className="panel">
      <h2 className="faq-q" style={{ fontSize: 18 }}>
        {tr('Identity package', '身份包')}
      </h2>
      {!pack || pack.circuits.length === 0 ? (
        <div className="notice notice-info">
          {tr(
            'No circuits are attached yet. The owner can tape out a rule certificate and publish it on the card.',
            '还没有挂载电路。所有者可以流片一张规则电路，并随身份卡一起发布。',
          )}
        </div>
      ) : (
        <>
          <p className="body-2" style={{ fontSize: 16 }}>
            {tr(
              `One name, ${pack.circuits.length} immutable circuit${pack.circuits.length === 1 ? '' : 's'}. Changing a limit can create a new signed card version; changing the decision logic requires a new circuit.`,
              `一个名字挂载了 ${pack.circuits.length} 张不可变电路。修改预算等参数可以生成新的签名卡片版本；修改判断逻辑则需要新电路。`,
            )}
          </p>
          <div style={{ display: 'grid', gap: 10 }}>
            {pack.circuits.map((circuit) => (
              <div
                key={`${circuit.chainId}:${circuit.processor}:${circuit.circuitId}`}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(80px, 0.7fr) minmax(0, 2fr) auto',
                  gap: 12,
                  alignItems: 'center',
                  padding: '10px 0',
                  borderBottom: '1px solid var(--line)',
                }}
              >
                <span className="mono">{circuit.role}</span>
                <span>
                  <span className="mono">{circuit.template}</span>
                  <br />
                  <span className="record-sample-label" style={{ color: 'var(--ink-3)' }}>
                    {tr(`circuit #${circuit.circuitId} · chain ${circuit.chainId}`, `电路 #${circuit.circuitId} · 链 ${circuit.chainId}`)}
                  </span>
                </span>
                <span className={circuit.active ? 'status status-ok' : 'status'}>
                  {circuit.active ? tr('active', '启用') : tr('paused', '暂停')}
                </span>
              </div>
            ))}
          </div>
          <p className="record-sample-label" style={{ marginBottom: 0, color: 'var(--ink-3)' }}>
            {tr(
              `Package version ${pack.version}. Each circuit reference is public because it is part of the owner-signed card.`,
              `身份包版本 ${pack.version}。所有电路引用都包含在所有者签名的卡片中，因此是公开信息。`,
            )}
          </p>
        </>
      )}
    </div>
  );
}
