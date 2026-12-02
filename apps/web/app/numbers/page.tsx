import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig, fetchMetrics } from '@/lib/api';

export const metadata = {
  title: 'Numbers',
  description: 'TapeID deployment and adoption numbers, starting from zero without inherited history.',
};

export default async function NumbersPage() {
  const [config, metricsPayload] = await Promise.all([
    fetchConfig(),
    fetchMetrics().catch(() => null),
  ]);
  const metrics = metricsPayload?.data ?? null;
  const deployed = config.chain.chainId === 196 && Boolean(config.l2Registry && config.registrar);
  const names = metrics?.chain.names ?? 0;
  const cards = metrics?.namesWithCard ?? 0;
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <main className="narrow">
          <h1 className="h2">Numbers</h1>
          <p className="body-2">
            These numbers are read from the current X Layer deployment. Names and cards are counted
            from the registrar and published records; TapeOut evaluations are read from the processor
            rather than estimated by this page.
          </p>
          <dl className="kv">
            <dt>Deployment</dt>
            <dd>{deployed ? 'X Layer mainnet · chain 196' : 'X Layer deployment pending'}</dd>
            <dt>TapeOut integration</dt>
            <dd>45-gate spending guard · {config.chain.chainId === 196 ? 'X Layer' : 'not on X Layer'}</dd>
            <dt>Names</dt>
            <dd>{names}</dd>
            <dt>Cards</dt>
            <dd>{cards}</dd>
            <dt>Records</dt>
            <dd>{metrics ? 'record registry deployed; indexed count not inherited' : 'unavailable'}</dd>
            <dt>Anchored batches</dt>
            <dd>{metrics ? '0 published by TapeID' : 'unavailable'}</dd>
          </dl>
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
