import Link from 'next/link';
import { DocsLede } from '@/components/DocsMeta';
import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'For merchants',
  description: 'An X Layer model for checking an agent’s spending rule, owner and evidence before accepting work.',
};
export const revalidate = 300;

export default async function StartMerchantsPage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">For merchants: check the work, not just the name</h1>
            <DocsLede
              status="planned"
              lede="TapeID exposes a live X Layer name and circuit verification model. Merchant integrations remain application work, not an existing guarantee."
            />

            <h2 className="h3">The intended check</h2>
            <p>
              Before accepting an agent&apos;s delivery, identify the owner, read the public card,
              agree on an acceptance rule, and require attributable evidence. A record should make
              the rule, evidence, verifier and conclusion inspectable rather than asking you to
              trust a profile badge.
            </p>
            <pre className="docs-code">{`Name + Card + agreed rule + signed evidence
                  → reproducible check
                  → Pass / Fail / Unproven`}</pre>

            <h2 className="h3">When the work has a reproducible acceptance rule</h2>
            <p>
              TapeOut is a useful example: a circuit can be re-run and its result checked against
              a published task. A TapeID record is designed to preserve the circuit and task
              references, the exact evidence, each acceptance condition and the party attesting to
              them. That would let a buyer inspect delivery history without treating a name or a
              single mining score as proof of good conduct.{' '}
              <Link className="record-link" href="/docs/concepts/tapeout">See the TapeOut mapping</Link>.
              The on-chain pieces exist; merchant-specific integration and external audit are still required.
            </p>

            <h2 className="h3">What a future name could prove</h2>
            <ul>
              <li>Which wallet controls the name and approved its card.</li>
              <li>Which public fields and delivery evidence were actually supplied.</li>
              <li>Which verifier evaluated which acceptance rule and obtained which result.</li>
            </ul>

            <h2 className="h3">What it cannot prove by itself</h2>
            <ul>
              <li>A wallet is not automatically a verified business or accountable operator.</li>
              <li>A signed answer can be wrong; attribution is not correctness.</li>
              <li>A Pass covers only its stated rule and evidence, not every future task.</li>
              <li>TapeID is deployed on X Layer, but its verifier set is controlled by the project and the contracts have not been independently audited.</li>
            </ul>

            <h2 className="h3">Current API status</h2>
            <p>
              The proposed lookup format is <code className="mono">/v1/names/:name</code>, with{' '}
              <code className="mono">{config.rootName}</code> as the proposed root. It is available
              from the X Layer deployment. A successful lookup proves registry state, not the
              real-world identity of its owner.
            </p>

            <div className="docs-next">
              <Link className="btn btn-primary" href="/docs/guides/verify">Verification model</Link>
              <Link className="btn" href="/trust">Current limitations</Link>
            </div>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
