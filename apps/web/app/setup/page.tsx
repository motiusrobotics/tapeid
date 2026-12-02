import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'Turn on name resolution',
  description: 'The one-time setup for the root name: point the resolver and check what wallets see.',
};
export const dynamic = 'force-dynamic';

/**
 * A page for exactly one person, run exactly once: the owner of the root name.
 *
 * It is linked from the developer page rather than the main navigation, because
 * every visitor except the owner has nothing to do here.
 */
export default async function SetupPage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} expectedChainIds={[1]} />
        <main className="narrow">
          <h1 className="h2">Name resolution is not deployed</h1>
          <p className="body-2">
            TapeID does not own a configured root name or resolver. The inherited setup flow is
            disabled so it cannot construct a transaction against source-project infrastructure.
          </p>
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
