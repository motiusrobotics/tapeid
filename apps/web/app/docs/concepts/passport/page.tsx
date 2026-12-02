import Link from 'next/link';
import { DocsLede, StatusTag } from '@/components/DocsMeta';
import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'Name, Card and Record',
  description: 'The TapeID identity model and its explicitly undeployed status.',
};
export const revalidate = 300;

export default async function PassportConceptPage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">Name, Card and Record</h1>
            <DocsLede status="design" lede="The TapeID identity model. The source contains local interfaces and formats; nothing in this model is deployed as a TapeID service." />
            <div className="notice notice-info">
              TapeID is not deployed. It uses TapeOut for rule certificates only. TapeOut makes circuit
              execution and acceptance reproducible; TapeID is the separate identity and
              work-history application layer. See{' '}
              <Link className="record-link" href="/docs/concepts/tapeout">how the two are designed
              to compose</Link>.
            </div>

            <h2 className="h3">Name</h2>
            <p>
              The deployment issues an ERC-721 name on X Layer under <code className="mono">{config.rootName}</code>{' '}
              (an ENS-style Durin registry, not resolved through ENS in this version) and an owner-controlled
              identifier. No TapeID registry or resolver is deployed, and
              no source-project address or gateway is inherited.
            </p>

            <h2 className="h3" id="card">Card</h2>
            <p>
              An ERC-8004-style document describes the agent, its services and how to reach it. The
              local editor demonstrates opt-in public fields and content hashing. No TapeID card has
              been published on chain; the claiming wallet pays its own gas.
            </p>

            <h2 className="h3">Record</h2>
            <div className="docs-lede-row">
              <StatusTag kind="design" />
              <p className="docs-lede" style={{ fontSize: 16 }}>No deployed record contract, certified record or anchored batch exists.</p>
            </div>
            <p>
              The intended record binds acceptance criteria, results and evidence so a verifier can
              recompute its commitments. The shape is chosen for work that already has published
              acceptance rules — a taped-out circuit scored against a task, for instance;{' '}
              <Link className="record-link" href="/docs/concepts/tapeout">the mapping is described
              here</Link>. Local examples are synthetic. They do not demonstrate real work,
              independent verification or a TapeOut integration.
            </p>

            <h2 className="h3" id="vault">Vault and bond</h2>
            <p>
              These are not part of the homepage&apos;s core Name / Card / Record model. Any future
              payment vault or bond remains a separate design concern; neither is running or offered.
            </p>

            <h2 className="h3">Ownership and transfer</h2>
            <p>
              Owner control and transfer behaviour are design goals, not deployed guarantees. A
              future implementation must define how a transfer affects cards and records before any
              reset rule can be claimed.
            </p>

            <div className="docs-next">
              <Link className="btn btn-primary" href="/docs/concepts/pricing">Pricing and limits</Link>
              <Link className="btn" href="/docs/guides/verify">Verification and limits</Link>
            </div>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
