import Link from 'next/link';
import { DocsLede } from '@/components/DocsMeta';
import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'Pricing and limits',
  description: 'TapeID free and paid identity tiers, X activation limits and Circuit NFT pricing.',
};

export const revalidate = 300;

export default async function PricingConceptPage() {
  const config = await fetchConfig();

  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">Pricing and limits</h1>
            <DocsLede
              status="live"
              lede="A verified X account can claim one long name with no registration fee and pays X Layer gas. A paid own Guard Circuit is $9; short names remain separate."
            />

            <h2 className="h3">Current status</h2>
            <table className="docs-table">
              <tbody>
                <tr><td>Free long names</td><td>One per verified X account and wallet</td></tr>
                <tr><td>Campaign limit</td><td>50 activations/day, 500 total</td></tr>
                <tr><td>Activation</td><td>Public X post from the bound account</td></tr>
                <tr><td>Gas</td><td>Paid by the user's wallet</td></tr>
                <tr><td>Payment stamps</td><td>Disabled</td></tr>
                <tr><td>Record certification</td><td>Not offered</td></tr>
                <tr><td>Own Guard Circuit</td><td>$9, 45 NAND burned on the TapeID processor</td></tr>
              </tbody>
            </table>

            <h2 className="h3">Planned at launch</h2>
            <table className="docs-table">
              <tbody>
                <tr><td>Names of 5–15 characters</td><td>No registration fee after X activation; user pays gas</td></tr>
                <tr><td>Public Guard circuit</td><td>Included with every free name; no per-user NAND burn</td></tr>
                <tr><td>Own Guard circuit</td><td>$9; the Circuit NFT belongs to the buyer</td></tr>
                <tr><td>Genesis offer</td><td>One four-character name free with each rule certificate, for the first 1,000 certificates</td></tr>
                <tr><td>Three-character names</td><td>Sold, price published before sale</td></tr>
                <tr><td>One and two characters</td><td>Held by the project</td></tr>
              </tbody>
            </table>
            <p>
              Paid checkout stays disabled until the final quote rail and treasury are reviewed.
              The public price is USD-denominated; one native OKB transaction is the intended user
              flow.
            </p>

            <h2 className="h3">Rules before any launch</h2>
            <ul>
              <li>Publish the exact price, recipient, quota and refund policy before taking payment.</li>
              <li>Never sell a Pass, hide a Fail or convert missing evidence into a positive record.</li>
              <li>Do not describe a development mint on a throwaway chain as a public registration.</li>
              <li>Do not reuse source-project wallets, invitations, payment history or sponsorship.</li>
            </ul>

            <h2 className="h3">Local development</h2>
            <p>
              Developers can test registration and signature flows on a local chain with disposable
              keys. That is a software test, not a claim that {config.rootName} or any TapeID name
              is owned, deployed or available to the public.
            </p>

            <div className="docs-next">
              <Link className="btn btn-primary" href="/docs/start/developers">Local developer guide</Link>
              <Link className="btn" href="/trust">Current limitations</Link>
            </div>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
