import { AnchorList } from '@/components/AnchorList';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'Anchored batches',
  description: 'Every anchored record batch: the merkle root, the count, the transaction — and the button that recomputes it locally.',
};

export default async function AnchorsPage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <main className="narrow">
          <h1 className="h2">Anchored batches</h1>
          <p className="body-2">
            TapeID has no published record-anchor batches yet. The X Layer record contract is
            deployed separately and does not inherit data from any source project. When a TapeID
            batch exists, this page will list its merkle root and provide local recomputation.
          </p>
          <AnchorList />
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
