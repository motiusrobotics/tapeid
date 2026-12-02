import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'Terms',
  description: 'Current TapeID development status and the limits that must apply before any public launch.',
};
export const revalidate = 3600;

export default async function TermsPage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <main className="narrow">
          <h1 className="h2">Terms</h1>
          <p className="body-2">
            TapeID is an independent X Layer hackathon deployment, not an official TapeOut or OKX
            service. Registration, free X-activated claims and paid upgrades depend on the availability,
            quota and price shown in the product at the time of use. Last updated 2026-12-02.
          </p>

          <h2 className="h3">What is available</h2>
          <div className="body-2">
            <p>
              The source code provides local formats and test flows for a Name, Card and Record.
              The domain {config.siteUrl} is reserved, but a reserved domain is not a deployed
              service. The identifier {config.rootName} is proposed; this page does not claim its
              ownership or any contract deployment.
            </p>
          </div>

          <h2 className="h3">No current offer</h2>
          <div className="body-2">
            <p>
              Free X-activated claims are limited by the published campaign quota and the owner
              pays X Layer gas. Paid Circuit NFT
              checkout remains disabled until the final quote rail and treasury review. The current
              service has no external audit, service-level commitment or guaranteed response time.
            </p>
          </div>

          <h2 className="h3">Development use</h2>
          <div className="body-2">
            <p>
              Never place a production key or seed phrase in chat. Registry writes are irreversible;
              a transferred name invalidates the prior social activation. Software is provided
              without a promise of availability, fitness for a particular purpose or future value.
            </p>
          </div>

          <h2 className="h3">Rules for the current deployment</h2>
          <div className="body-2">
            <ul style={{ paddingLeft: 18 }}>
              <li>Publish the actual chain, contracts, fees, limits and support process first.</li>
              <li>Only the name owner may authorize owner-controlled updates.</li>
              <li>Missing evidence must remain Unproven; payment cannot purchase a Pass.</li>
              <li>Do not imply verification, partnerships or endorsements that do not exist.</li>
              <li>Explain irreversible chain writes and data retention before collecting user data.</li>
            </ul>
          </div>

          <p className="body-2" style={{ opacity: 0.75 }}>{config.legalDisclaimer.en}</p>
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
