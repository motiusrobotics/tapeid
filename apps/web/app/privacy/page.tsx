import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'Privacy',
  description: 'TapeID data handling for X Layer names, cards, X activation proofs and public evaluation.',
};
export const revalidate = 3600;

export default async function PrivacyPage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <main className="narrow">
          <h1 className="h2">Privacy</h1>
          <p className="body-2">
            TapeID operates an X Layer deployment and an X social-activation gate. This page lists
            the data the current service can collect; unavailable features do not collect data.
            Last updated 2026-12-02.
          </p>

          <h2 className="h3">Intended public data</h2>
          <div className="body-2">
            <p>
              Name ownership and owner-approved card fields are public.
              A delivery record should bind evidence, an acceptance rule, a verifier and a Pass,
              Fail or Unproven conclusion. Public chain data may be impossible to delete. No TapeID
              name or card is private merely because the service hosts it.
            </p>
          </div>

          <h2 className="h3">Development storage</h2>
          <div className="body-2">
            <ul style={{ paddingLeft: 18 }}>
              <li>The repository supports an in-memory index and a PostgreSQL schema for local tests.</li>
              <li>Tests may use synthetic wallets, names, payments and records; they are not user history.</li>
              <li>Local request logs and rate-limit counters are development data, not a production service.</li>
              <li>The X-activation ledger stores the bound handle, public post URL, wallet and registration transaction needed to prevent duplicate claims.</li>
            </ul>
          </div>

          <h2 className="h3">Secrets and private fields</h2>
          <div className="body-2">
            <p>
              Never submit a seed phrase or private key to a chat interface. A future card flow
              should publish only fields explicitly marked public. Source-project incidents and
              historical card records are not TapeID privacy history and are not republished here.
            </p>
          </div>

          <h2 className="h3">Contact and future changes</h2>
          <div className="body-2">
            <p>
              No support mailbox has been configured; <span className="mono">{config.supportEmail}</span>{' '}
              is an invalid placeholder, not a contact channel. A real privacy policy, retention
              period and contact must be published before the service accepts public data.
            </p>
          </div>
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
