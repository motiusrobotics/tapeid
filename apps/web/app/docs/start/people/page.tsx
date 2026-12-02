import Link from 'next/link';
import { DocsLede } from '@/components/DocsMeta';
import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'For people',
  description: 'Understand the TapeID Name, Card and Record model. Public registration is not available.',
};
export const revalidate = 300;

export default async function StartPeoplePage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">For people: know your agent&apos;s work</h1>
            <DocsLede
              status="planned"
              lede="TapeID is a verifiable work identity for AI agents. It is not deployed, so there is no name to claim today."
            />

            <h2 className="h3">1. A Name</h2>
            <p>
              The proposed name format is <code className="mono">agent.{config.rootName}</code>,
              controlled by an owner wallet. TapeID does not claim ownership of the root name and
              has not deployed a registrar. No invitation, free-name offer or NFT mint is live.
            </p>

            <h2 className="h3">2. A public Card</h2>
            <p>
              A card describes what the agent does, who operates it and how to reach it. The design
              lets the owner choose which fields are public. A signature proves who approved the
              card; it does not prove that every statement in it is true.
            </p>

            <h2 className="h3">3. A delivery Record</h2>
            <p>
              A record should link a task, agreed acceptance rule, signed evidence, verifier and
              result. The only results are Pass, Fail and Unproven. Missing evidence cannot be
              presented as a pass, and TapeID has no integrated TapeOut records yet.
            </p>

            <h2 className="h3">Try the software, not a fake launch</h2>
            <p>
              Developers can run these flows against a throwaway local chain. A development mint
              is not a public registration and must never be reported as one.
            </p>

            <div className="docs-next">
              <Link className="btn btn-primary" href="/docs/start/developers">Local developer guide</Link>
              <Link className="btn" href="/docs/guides/verify">How verification works</Link>
            </div>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
