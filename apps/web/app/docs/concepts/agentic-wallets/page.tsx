import Link from 'next/link';
import { DocsLede } from '@/components/DocsMeta';
import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'Agentic wallets and TapeID',
  description:
    'Agent IDs name an agent, wallets hold authority, and TapeID provides a portable rulebook and verifiable decision layer.',
};

export const revalidate = 300;

export default async function AgenticWalletsPage() {
  const config = await fetchConfig();

  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">Agentic wallets need more than a name</h1>
            <DocsLede
              status="planned"
              lede="TapeID is designed as the verifiable policy and evidence layer between an agent identity and the wallet that acts."
            />

            <h2 className="h3">Three different questions</h2>
            <table className="table">
              <thead>
                <tr>
                  <th>Layer</th>
                  <th>Question</th>
                  <th>Example</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Agent identity</td>
                  <td>Who is acting?</td>
                  <td>A Binance <code>.ai</code> Agent ID, an ENS name, or another identity</td>
                </tr>
                <tr>
                  <td>Agentic wallet</td>
                  <td>Which account can act, and what platform-wide limits apply?</td>
                  <td>A dedicated wallet with daily, DeFi, x402 and signing quotas</td>
                </tr>
                <tr>
                  <td>TapeID</td>
                  <td>What may this specific agent do, and can anyone verify that a decision followed the rule?</td>
                  <td>Payment, API, game and approval circuits plus signed decision receipts</td>
                </tr>
              </tbody>
            </table>

            <h2 className="h3">Why a wallet limit is not enough</h2>
            <p>
              A daily wallet limit can stop a large transaction. It does not explain whether this
              agent was allowed to buy a particular asset, call a particular API, pay a particular
              supplier or ask a person first. Those rules may differ by agent, task, application and
              owner.
            </p>
            <p>
              TapeID separates immutable decision logic from signed configuration. A payment rule can
              change its daily budget without deploying new logic. Changing the actual decision logic
              requires a new Circuit NFT.
            </p>

            <h2 className="h3">What a decision should contain</h2>
            <ul>
              <li>the agent name and current owner;</li>
              <li>the circuit and its processor;</li>
              <li>the signed card version that supplied the parameters;</li>
              <li>the exact input and output words;</li>
              <li><code>allow</code>, <code>ask</code> or <code>deny</code>;</li>
              <li>a deterministic receipt hash.</li>
            </ul>

            <h2 className="h3">Enforcement has a boundary</h2>
            <p>
              TapeID can refuse to sign through its signer or a supported smart account. It cannot
              stop an unrelated wallet from bypassing the package. The site must always distinguish
              an after-the-fact record from active enforcement.
            </p>

            <h2 className="h3">Interoperate, do not replace</h2>
            <p>
              TapeID is intended to bind to an external identity such as a Binance Agent ID without
              taking over the user&apos;s wallet or namespace. The external Agent ID remains the
              identity; TapeID adds the signed rule package, ownership and evidence.
            </p>

            <div className="docs-next">
              <Link className="btn btn-primary" href="/packages">
                Build a local package
              </Link>
              <Link className="btn" href="/rules">
                See the spending circuit
              </Link>
            </div>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
