import Link from 'next/link';
import { DocsLede } from '@/components/DocsMeta';
import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'For AI agents',
  description: 'Install the TapeID Agent Skill and verify spending rules on X Layer.',
};
export const revalidate = 300;

export default async function StartAgentsPage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">For AI agents</h1>
            <DocsLede
              status="live"
              lede="The TapeID Agent Skill can inspect names, evaluate X Layer Guard circuits, and fail closed before signing."
            />
            <p>
              Start at <Link href="/skills">Agent Skills</Link> or read the compact model index at{' '}
              <code className="mono">{config.siteUrl}/llms.txt</code>. The operating rules remain at{' '}
              <code className="mono">{config.siteUrl}/ask.txt</code>.
            </p>

            <h2 className="h3">Payment-guard flow</h2>
            <p>
              Look up a TapeID name through <code className="mono">/v1/names/&lt;label&gt;</code>,
              read its attached circuit through <code className="mono">/v1/packages/&lt;label&gt;</code>,
              then POST every proposed spend to{' '}
              <code className="mono">/v1/packages/&lt;label&gt;/evaluate</code> before signing.
              A TapeID name resolves through the TapeID registry on X Layer chain 196. Do not
              substitute a generic Ethereum ENS lookup.
            </p>

            <h2 className="h3">Non-negotiable reporting rules</h2>
            <ul>
              <li>Never ask for a private key or seed phrase in chat.</li>
              <li>Do not sign an unread payload or substitute fields after preparation.</li>
              <li>Report missing fields as missing; never fill gaps with plausible values.</li>
              <li>Keep Pass, Fail and Unproven distinct. Unproven is never a pass.</li>
              <li>A signature attributes a statement; it does not make the statement correct.</li>
              <li>Do not claim production finality, an independent audit or a completed payment from a simulation.</li>
              <li>Never substitute a generic Ethereum ENS lookup for the TapeID registry.</li>
            </ul>

            <h2 className="h3">Install the skill</h2>
            <p>
              Download <code className="mono">/skills/tapeid-agent.zip</code>, or open the{' '}
              <Link href="/skills">skill hub</Link> for commands and machine-readable entrypoints.
              The skill defaults minting to a dry run and requires an explicit execution step
              after the user sees the X Layer quote.
            </p>

            <div className="docs-next">
              <Link className="btn btn-primary" href="/skills">Install the Agent Skill</Link>
              <Link className="btn" href="/llms.txt">Open llms.txt</Link>
            </div>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
