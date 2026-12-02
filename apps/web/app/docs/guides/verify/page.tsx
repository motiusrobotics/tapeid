import Link from 'next/link';
import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'Verify',
  description: 'Local TapeID verification formats and the limits of undeployed software.',
};
export const revalidate = 300;

export default async function VerifyPage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">Verify formats locally</h1>
            <p className="docs-lede">TapeID is not deployed. These tools check supplied data; they do not prove a live name, card, record or anchor.</p>

            <h2 id="verify" className="h3">What can be checked</h2>
            <pre className="docs-code">{`# Open the browser verifier for synthetic or supplied records
${config.siteUrl}/verify

# Run the local verification test path when dependencies are available
pnpm verify:local

# Run the ERC-8412 draft conformance vectors (23 supplied cases)
pnpm verify:vectors

# A future registry may expose this read shape; no address is supplied today
cast call <registry> 'owner(bytes32)(address)' <node> --rpc-url <rpc>

# A future card may use this text-record key
tapeid.card`}</pre>
            <p>
              A merkle root can be recomputed from records and compared with supplied anchor data.
              That proves internal consistency only. TapeID currently has no anchor transaction.
            </p>

            <h2 id="tapeout-check" className="h3">Checking TapeOut-shaped evidence</h2>
            <p>
              The design distinguishes a circuit&apos;s execution result from the evidence about
              its author and delivery. A future checker would first obtain the circuit and task
              data from their authoritative sources, then bind those exact observations into a
              TapeID criteria, bundle and attestation package. The following illustrates the
              public read shapes; it is not a configured TapeOut integration and has no working
              TapeOut address or RPC supplied here.
            </p>
            <pre className="docs-code">{`# Against the particular TapeOut deployment being examined
cast call <processor> 'netlist(uint256)(bytes)' <circuit-id> --rpc-url <rpc>
cast call <processor> 'eval(uint256,bytes)(bytes)' <circuit-id> <inputs> --rpc-url <rpc>

# Save the exact returned bytes and the input/output observations.
# Compute their commitments, then verify the assembled local package:
node packages/verify/dist/cli.js case.json

# Check a supplied 128-byte anchor payload against a records array:
node packages/verify/dist/cli.js \\
  --anchor-data <tag-root-count-timestamp> --records batch.json`}</pre>
            <p>
              Re-running <code className="mono">eval</code> can check execution for the supplied
              circuit and inputs. It does not establish circuit ownership, name control, evidence
              completeness or the honesty of the verifier. The current local verifier checks the
              record documents and their decision rule; it does not fetch or execute TapeOut
              circuits. See the <Link href="/docs/concepts/tapeout">record mapping</Link> and the{' '}
              <Link href="/docs/concepts/tapeout-protocol">sourced protocol details</Link>.
            </p>

            <h2 id="rules" className="h3">Current limits</h2>
            <table className="docs-table">
              <thead><tr><th>Area</th><th>Status</th></tr></thead>
              <tbody>
                <tr><td>Deployment</td><td>None; registry and gateway are unconfigured in the fallback.</td></tr>
                <tr><td>TapeOut</td><td>No integration. TapeOut is a separate circuit execution and acceptance protocol; the record format is designed to carry that kind of work — see <Link href="/docs/concepts/tapeout">the mapping</Link>.</td></tr>
                <tr><td>Names and cards</td><td>Local interfaces only; zero issued or published by TapeID.</td></tr>
                <tr><td>Records and anchors</td><td>Zero; examples are not production history.</td></tr>
                <tr><td>Sales and gas</td><td>Free X-activated names are available; the claiming wallet pays gas.</td></tr>
              </tbody>
            </table>

            <h2 id="not-true" className="h3">Not true yet</h2>
            {/* claims-allow-block: independent-verifier — this section denies the quoted claims */}
            {/* claims-allow-block: record-not-modifiable — denied claim */}
            {/* claims-allow-block: external-audit — denied claim */}
            <table className="docs-table">
              <thead><tr><th>Claim we do not make</th><th>Why</th></tr></thead>
              <tbody>
                <tr><td>&ldquo;Independently verified.&rdquo;</td><td>No independent production verifier is deployed.</td></tr>
                <tr><td>&ldquo;Records cannot be altered.&rdquo;</td><td>No TapeID record contract or anchor exists.</td></tr>
                <tr><td>&ldquo;Audited.&rdquo;</td><td>No external audit is claimed.</td></tr>
              </tbody>
            </table>
            {/* claims-allow-end: * */}
            <p>Current counts are published at <Link href="/numbers">/numbers</Link>, including the zeroes.</p>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
