import Link from 'next/link';
import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'REST API',
  description: 'TapeID local REST development endpoints and response conventions. The public API is not deployed.',
};
export const revalidate = 300;

const endpoints = [
  ['GET', '/config', 'Development brand, chain and feature configuration.'],
  ['GET', '/names/:name/available', 'Policy and availability; without a registry, no chain availability is claimed.'],
  ['GET', '/names/:name', 'Local owner, public card and record fields; missing data remains null.'],
  ['GET', '/names?owner=0x…', 'Local indexed names for an owner.'],
  ['GET', '/names/:name/card/versions', 'Local card-version metadata.'],
  ['PUT', '/names/:name/card', 'Owner-signed card publication with server-submitted write.'],
  ['POST', '/requests', 'Create a local owner-confirmation request.'],
  ['GET', '/requests/:id', 'Read that local request.'],
  ['POST', '/names/claim', 'Submit an EIP-712 signature to a configured local test registrar.'],
  ['GET', '/invitations', 'Development counts; the TapeID invitation list is empty.'],
  ['GET', '/genesis', 'Development derived view; TapeID has no genesis names.'],
  ['GET', '/metrics', 'Local test metrics, not adoption or revenue.'],
  ['POST', '/names/purchase/quote', 'Payment test path; disabled in TapeID configuration.'],
  ['POST', '/names/purchase', 'Payment test path; no public purchase exists.'],
  ['GET', '/passport/:name', 'Development payment data, not a financial credential.'],
  ['PUT', '/names/:name/payment-address', 'Owner-signed local payment-address binding.'],
  ['GET', '/package-templates', 'Circuit definitions available for an identity package.'],
  ['POST', '/packages/quote', 'Reserve a name plus one or more circuits for a short window.'],
  ['POST', '/packages/quotes/:id/checkout', 'Prepare the signed atomic name-and-circuit checkout.'],
  ['POST', '/packages/quotes/:id/settle', 'Verify the atomic mint receipt and index the package.'],
  ['GET', '/packages/:name', 'Read the circuits attached to a name.'],
  ['POST', '/packages/:name/evaluate', 'Evaluate an action through the active circuits.'],
  ['POST', '/packages/:name/interpret', 'Preview a one-sentence parameter change.'],
  ['GET', '/market/listings', 'Active whole-package resale listings.'],
];

export default async function ApiPage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">REST API</h1>
            <p className="docs-lede">
              Local base URL <code className="mono">http://127.0.0.1:3001/v1</code>. The reserved
              public URL <code className="mono">{config.siteUrl}/v1</code> is not deployed.
              Responses use <code className="mono">summary</code>, <code className="mono">data</code>,
              <code className="mono"> errors</code> and <code className="mono">meta</code>;
              <code className="mono"> meta.verified</code> must not be true without a chain read.
            </p>
            <table className="docs-table">
              <thead><tr><th>Method</th><th>Path</th><th>Development behavior</th></tr></thead>
              <tbody>{endpoints.map(([method, path, description]) => (
                <tr key={`${method} ${path}`}>
                  <td><span className="docs-badge">{method}</span></td>
                  <td><code>{path}</code></td><td>{description}</td>
                </tr>
              ))}</tbody>
            </table>
            <p>
              Owner signatures are checked before a write. A local transaction is not a public
              TapeID deployment. Purchases, invitations, payment stamps and sponsorship are not
              current product offers.
            </p>
            <div className="docs-next">
              <Link className="btn btn-primary" href="/docs/reference/mcp">MCP tools</Link>
              <Link className="btn" href="/docs/start/developers#http">Local HTTP example</Link>
            </div>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
