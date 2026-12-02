import Link from 'next/link';
import { DocsLede } from '@/components/DocsMeta';
import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'Economics',
  description: 'TapeID’s free identity, own-circuit upgrade, sponsorship cap and X activation model.',
};

export const revalidate = 300;

export default async function EconomicsPage() {
  const config = await fetchConfig();

  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">Economics</h1>
            <DocsLede
              status="live"
              lede="Identity is the acquisition layer; owned circuits and recurring evaluation are the paid layers. No token is required."
            />

            <h2 className="h3">What exists today</h2>
            <p>
              The free tier uses one canonical Guard circuit so 500 free users do not burn 22,500
              NAND. A $9 upgrade mints a separate Circuit NFT owned by the user. NAND is paid from a
              project-owned BEM reserve; users do not need to acquire BEM.
            </p>

            <h2 className="h3">What a future model must prove</h2>
            <ul>
              <li>The $9 fee buys a Circuit NFT and the operation that creates it, not a Pass result.</li>
              <li>Fail and Unproven remain visible. Money never changes evidence into acceptance.</li>
              <li>Any recipient, quota and refund rule is published before a payment flow opens.</li>
              <li>Paid checkout remains closed until the final treasury and quote flow are reviewed.</li>
            </ul>

            <h2 className="h3">Possible services, not current offers</h2>
            <p>
              Future revenue can come from additional circuits, higher evaluation volume and
              enterprise integrations. The free tier has no registration fee and the user pays
              network gas; the public Guard circuit keeps TapeID's own marginal cost low.
            </p>

            <h2 className="h3">No token promise</h2>
            <p>
              There is no token, sale, pre-sale, yield, buyback or reward program. Nothing on this
              page is investment advice or a promise of future value.
            </p>

            <div className="docs-next">
              <Link className="btn btn-primary" href="/trust">Current limitations</Link>
              <Link className="btn" href="/numbers">The zero baseline</Link>
            </div>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
