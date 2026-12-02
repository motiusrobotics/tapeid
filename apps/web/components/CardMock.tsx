import { BrandMark } from './BrandMark';

/**
 * The name card the design draws next to the hero.
 *
 * It is a mockup, so the fields are static — except the name, which follows
 * whatever the visitor is searching for. The spending rule is decorative: no
 * rule certificate exists yet, and nothing here is ever read from the API
 * pretending to be real data. The visible "Example" chip exists so no
 * number on this card can be mistaken for a chain fact.
 */
export function CardMock({ label, rootName }: { label: string; rootName: string }) {
  const mrz = `TAPE<<${label.toUpperCase().replace(/[^A-Z0-9]/g, '<').slice(0, 20)}`;

  return (
    <div className="card-wrap">
      <div className="card" aria-hidden="true">
        <div className="card-top">
          <span className="card-kicker">Example card</span>
          <span className="card-badge">
            <svg width="14" height="14" viewBox="0 0 18 18" fill="none">
              <path
                d="M3.5 9.5l3.5 3.5 7.5-8"
                stroke="var(--accent-soft-ink)"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Rule on chain
          </span>
        </div>
        <div className="card-name">
          <span className="card-label">{label}</span>
          <span className="card-root">.{rootName}</span>
        </div>
        <dl className="card-facts">
          <div>
            <dt>Owner</dt>
            <dd>0x7099…79C8</dd>
          </div>
          <div>
            <dt>Runs on</dt>
            <dd style={{ fontFamily: 'var(--font-sans)' }}>Personal AI assistant</dd>
          </div>
          <div>
            <dt>Spending rule</dt>
            <dd style={{ fontFamily: 'var(--font-sans)' }}>$100 / day</dd>
          </div>
        </dl>
        <div className="card-mrz">
          <span className="card-example">Example — no real name, owner or rule</span>
          {mrz}
        </div>
      </div>
    </div>
  );
}
