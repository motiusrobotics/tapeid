import Link from 'next/link';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'Trust model',
  description: 'TapeID current status, verification boundaries and the claims it does not make.',
};
export const revalidate = 3600;

export default async function TrustPage() {
  const config = await fetchConfig();
  const deployed = config.chain.chainId === 196 && Boolean(config.l2Registry && config.registrar);
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <main className="narrow">
          <h1 className="h2">Trust model: what is live, and what is not</h1>
          <p className="body-2">
            TapeID is an independent X Layer × TapeOut hackathon project. Contract addresses on this
            site are TapeID deployments, not inherited achievements. The live service is not
            independently audited.
          </p>

          <h2 className="h3">1. True today</h2>
          <ul className="body-2">
            <li>{deployed ? 'The name registry, registrar and product contracts are deployed on X Layer mainnet.' : 'The X Layer product deployment is still being completed.'}</li>
            <li>The 45-gate spending-guard circuit has 10 inputs, 2 outputs, depth 18 and was exhaustively checked on all 1,024 cases.</li>
            <li>The evaluate endpoint asks the configured TapeOut processor on X Layer with its free eval call; it does not return a local simulation as the on-chain answer.</li>
            <li>Enforcement is limited to the TapeID signer or a supported smart account. A wallet that ignores the result cannot be constrained by TapeID.</li>
            <li>TapeID is an independent project on TapeOut and X Layer, not an official TapeOut or OKX product.</li>
          </ul>

          <h2 className="h3" id="false-today">2. Claims TapeID does not make</h2>
          {/* claims-allow-block: name-not-modifiable — denied claims, not product promises */}
          {/* claims-allow-block: platform-cannot-modify — denied claims */}
          {/* claims-allow-block: record-not-modifiable — denied claims */}
          {/* claims-allow-block: independent-verifier — denied claims */}
          {/* claims-allow-block: cannot-be-changed — denied claims */}
          {/* claims-allow-block: blanket-audit — denied claims */}
          <ul className="body-2">
            <li><strong>&ldquo;The platform cannot change your name.&rdquo;</strong> The registry is ERC-721 and has no admin-transfer path, but this deployment has not been externally audited.</li>
            <li><strong>&ldquo;Independently verified.&rdquo;</strong> The current verifier is the project’s own service, not an independent institution.</li>
            <li><strong>&ldquo;Records cannot be changed.&rdquo;</strong> The record contract is append-only by construction, but its verifier set is still controlled by the project.</li>
            <li><strong>&ldquo;Audited.&rdquo;</strong> No external audit is claimed.</li>
            <li><strong>&ldquo;Available now.&rdquo;</strong> X-activated free names are live; users pay their own X Layer gas. Paid packages are not open yet.</li>
          </ul>
          {/* claims-allow-end: * */}

          <h2 className="h3">3. What verification means here</h2>
          <p className="body-2">
            The <Link className="record-link" href="/verify">verification page</Link> can check the
            structure and cryptographic consistency of supplied data. A successful check proves the
            data and chain record agree; it is not an external audit or a guarantee of future conduct.
          </p>

          <h2 className="h3">4. What still needs work</h2>
          <p className="body-2">
            The remaining work is an external security review, a durable production database,
            x402/OKX Agentic Wallet integration and a paid-service policy with real pricing. None is
            silently implied by the live demo.
          </p>
          <p className="body-2" style={{ opacity: 0.75 }}>
            There is no production SLA yet. The public contact is{' '}
            <span className="mono">{config.supportEmail}</span>.
          </p>
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
