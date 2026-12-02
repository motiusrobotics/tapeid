import Link from 'next/link';
import { DocsLede, StatusTag } from '@/components/DocsMeta';
import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'What is TapeID',
  description: 'TapeID Name, Card and Record formats on X Layer with explicit verification boundaries.',
};

export const revalidate = 300;

export default async function DocsPage() {
  const config = await fetchConfig();
  const deployed = config.chain.chainId === 196 && Boolean(config.l2Registry && config.registrar);
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">What is TapeID</h1>
            <DocsLede
              status={deployed ? 'live' : 'design'}
              lede="TapeID is an identity and rule-evaluation layer around a Name, a Card and an append-only Record. The current deployment targets X Layer and uses TapeOut guard circuits."
            />
            <p>
              TapeOut makes circuit execution and acceptance reproducible. TapeID is a separate
              identity and work-history application layer, designed to preserve who delivered the
              work, under which rule and with which evidence. The design does not replace or
              re-score TapeOut. The deployment is independent and does not inherit another
              project’s history — see the{' '}
              <Link className="record-link" href="/docs/concepts/tapeout">layered record mapping</Link>{' '}
              and the <Link className="record-link" href="/docs/concepts/tapeout-protocol">dated,
              sourced protocol reference</Link>.
            </p>
            <div className="three-grid">
              <div className="three-item">
                <StatusTag kind={deployed ? 'live' : 'design'} />
                <strong>Name</strong>
                <p>A human-readable agent identity: an ERC-721 name on X Layer under <code className="mono">{config.rootName}</code>, kept in a Durin-style registry.</p>
              </div>
              <div className="three-item">
                <StatusTag kind={deployed ? 'live' : 'design'} />
                <strong>Card</strong>
                <p>An owner-controlled ERC-8004-style description with opt-in public fields, written to the X Layer registry.</p>
              </div>
              <div className="three-item">
                <StatusTag kind={deployed ? 'live' : 'design'} />
                <strong>Record</strong>
                <p>An append-only X Layer format for criteria, results and evidence. The verifier set is still project-controlled.</p>
                <Link className="record-link" href="/docs/guides/verify">Local verification tools →</Link>
              </div>
            </div>
            <h2 className="h3" id="where-to-start">Where to start</h2>
            <ul>
              <li><Link className="record-link" href="/docs/start/people">For people</Link> — explore the local name and card interface.</li>
              <li><Link className="record-link" href="/docs/start/agents">For AI agents</Link> — read the local-development rules.</li>
              <li><Link className="record-link" href="/docs/start/merchants">For merchants</Link> — understand what a future record could prove.</li>
              <li><Link className="record-link" href="/docs/start/developers">For developers</Link> — inspect local REST and MCP interfaces.</li>
            </ul>
            <h2 className="h3">Current status</h2>
            <table className="docs-table">
              <thead><tr><th>Thing</th><th>Status</th><th>Reference</th></tr></thead>
              <tbody>
                <tr><td>Name</td><td>{deployed ? 'Live on X Layer' : 'Deployment pending'}</td><td><Link href="/numbers">public numbers</Link></td></tr>
                <tr><td>Card</td><td>{deployed ? 'Owner-signed cards supported' : 'Deployment pending'}</td><td><Link href="/docs/concepts/passport#card">card format</Link></td></tr>
                <tr><td>Record</td><td>{deployed ? 'Append-only contract deployed' : 'Deployment pending'}</td><td><Link href="/anchors">anchor status</Link></td></tr>
                <tr><td>TapeOut integration</td><td>45-gate Guard circuit · X Layer eval</td><td><Link href="/docs/concepts/tapeout">TapeID and TapeOut</Link></td></tr>
              </tbody>
            </table>
            <div className="docs-next">
              <Link className="btn btn-primary" href="/docs/start/people">Explore locally</Link>
              <Link className="btn" href="/docs/guides/verify">Verification and limits</Link>
            </div>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
