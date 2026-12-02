import Link from 'next/link';
import { DocsLede } from '@/components/DocsMeta';
import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'TapeOut, up close',
  description:
    'A dated reading of the public TapeOut protocol — mechanism, netlist format, scoring rule and ecosystem numbers — as the reference the TapeID mapping is checked against. Third-party data; no TapeID deployment or integration.',
};
export const revalidate = 300;

export default async function TapeoutProtocolPage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">TapeOut, up close</h1>
            <DocsLede
              status="design"
              lede="The public TapeOut protocol in enough detail to check the TapeID mapping against: the mechanism byte by byte, the published scoring rule, and the ecosystem numbers, each with its source and the date it was read. None of it is a TapeID achievement."
            />
            <div className="notice notice-info">
              Every figure on this page is third-party data read on 2026-10-16 from the public
              sources listed at the bottom. Figures drift; re-check one before relying on it. No
              partnership or endorsement by TapeOut, OKX, X Layer or Binance is claimed, and
              TapeID has no deployment or integration to pair with any of it.
            </div>

            <h2 className="h3">The mechanism</h2>
            <p>
              TapeOut puts logic on chain. Transistors of two kinds — <code className="mono">NAND</code>{' '}
              and <code className="mono">LATCH</code> — are laid out as a circuit, then taped out:
              the transistors are burned and the circuit becomes an immutable on-chain object with
              an id. A circuit is a small pure function — thousands of gates, not millions — and
              two read-only calls define everything a third party can do with it:
            </p>
            <pre className="docs-code">{`eval(uint256 id, bytes inputs) view returns (bytes)   free to call, no wallet needed
netlist(uint256 id) view returns (bytes)              the bytes exactly as taped out`}</pre>
            <p>
              The netlist format is public, so the digest a record commits to is over bytes anyone
              can fetch and re-read the same way:
            </p>
            <pre className="docs-code">{`netlist records, big-endian:
  NAND   = 0x00 . u24 a . u24 b    two input signals
  LATCH  = 0x01 . u24 d            one input, clocked
  REF    = 0x02 ...                calls another circuit;
                                   a REF anywhere sets mining weight to 0

signal order: 0 = constant 0, 1 = constant 1, then the inputs,
then one signal per gate. A gate reads only lower-numbered
signals. The last nOut signals are the outputs.

input packing: pin i is bit i of the inputs word
(documented for up to 8 pins).`}</pre>
            <p>
              Two limits shape real designs: a per-circuit size cap — about 25,000 gates by
              community figures, the exact contract cap unconfirmed — and a 12,000,000 gas ceiling
              per task run, read from the task registry.
            </p>

            <h2 className="h3">How a design is scored</h2>
            <p>
              The task bank holds 306 published tasks, 267 of them on chain — 222 combinational,
              84 sequential, 32 classed as trivial, with 15,381 reference NAND and 340 reference
              LATCH across the bank. The scoring rule below is the community-published reading of
              the mining formula; it has not been confirmed against a contract by us. The TapeID
              mapping does not depend on its details — only on the fact that the rule is published
              and reproducible:
            </p>
            <pre className="docs-code">{`b* = NAND count + LATCH count          both weigh 1
A  = g + 6s                            area: a latch costs six NAND
d  = longest combinational path        depth
C  = A x max(d, 1)^3                   cost: depth is punished cubically
q  = clamp(C_ref / C, 0.25, 4)         against the task's frozen reference
H  = (b* + K_task x q) x P             full premium only for the current
                                       best-known implementation`}</pre>
            <ul>
              <li>Depth is cubed, so a shallow circuit scores well and a deep one is expensive.</li>
              <li>A latch costs six NAND of area and can deepen the path.</li>
              <li>
                The design premium pays the current best-known implementation of a task only;
                a verified-but-not-best circuit earns the base rate.
              </li>
              <li>
                Emissions split about 99% to the verified pool and 1% to the unverified pool, so a
                circuit that fails verification earns almost nothing.
              </li>
            </ul>

            <h2 className="h3">The ecosystem in numbers</h2>
            <p>
              Read 2026-10-16 from the public research API and registry mirrors of the BNB Chain
              deployment. The &ldquo;source&rdquo; column says who published each figure; the
              reading is ours.
            </p>
            <table className="docs-table">
              <thead>
                <tr><th>Fact</th><th>Number</th><th>Source</th></tr>
              </thead>
              <tbody>
                <tr><td>Processors</td><td>1,267</td><td>registry</td></tr>
                <tr>
                  <td>Processors that can mine</td>
                  <td>2</td>
                  <td>registry — 99.8% of what gets built earns nothing</td>
                </tr>
                <tr><td>Circuits taped out</td><td>59,403</td><td>registry — supply is not scarce</td></tr>
                <tr><td>Circuit-market sales, all time</td><td>2,969</td><td>protocol count</td></tr>
                <tr>
                  <td>Unique buyers, all time</td>
                  <td>36</td>
                  <td>registry — against 2,492 unique sellers</td>
                </tr>
                <tr>
                  <td>Miners</td>
                  <td>20,013</td>
                  <td>registry — but about 11 active creators on a given day</td>
                </tr>
                <tr>
                  <td>Largest single wallet</td>
                  <td>1,026 circuits across 4 tasks</td>
                  <td>registry — farming, not designing</td>
                </tr>
                <tr>
                  <td>Verification pass rate</td>
                  <td>96.7% of miners</td>
                  <td>registry — acceptance is close to a formality</td>
                </tr>
                <tr>
                  <td>Official transistors</td>
                  <td>1,000,000 at 0.0005 BNB list — sold out</td>
                  <td>registry — the primary mint is closed</td>
                </tr>
              </tbody>
            </table>

            <h2 className="h3">What this means for an identity layer</h2>
            <p>Three of these numbers are the reason TapeID exists as a design:</p>
            <ul>
              <li>
                <strong>96.7% pass rate.</strong> Acceptance alone does not filter. What is left to
                check is the author — which name did the work, and what else it has delivered.
              </li>
              <li>
                <strong>36 buyers against 2,492 sellers.</strong> A buyer who cannot check a
                seller&apos;s history has nothing to price but the asking amount.
              </li>
              <li>
                <strong>1,026 circuits across 4 tasks from one wallet.</strong> Volume is anonymous
                today. A named, anchored history is what a farm cannot produce cheaply, because
                each entry in it costs real work under a published rule.
              </li>
            </ul>
            <p>
              This is also the limit of the claim: none of these numbers is TapeID&apos;s, TapeID
              does not fix any of them today, and the{' '}
              <Link className="record-link" href="/docs/concepts/tapeout">mapping</Link> that would
              let a record carry this kind of work is a format, not a pipeline.
            </p>

            <h2 className="h3">Sources</h2>
            <ul>
              <li>
                Public research API at <code className="mono">tapeout.work</code> —{' '}
                <code className="mono">/api/v1/processors</code>,{' '}
                <code className="mono">/api/v1/bem/tasks</code>,{' '}
                <code className="mono">/api/v1/bem/overview</code>,{' '}
                <code className="mono">/api/v1/bem/leaderboard</code>,{' '}
                <code className="mono">/api/v1/market-overview</code>,{' '}
                <code className="mono">/api/v1/daily-activity</code>,{' '}
                <code className="mono">/api/v1/protocol-pulse</code> — read 2026-10-16.
              </li>
              <li>
                Interface and netlist format: the community <code className="mono">tapemkt</code>{' '}
                repository (README, <code className="mono">NETLIST-FORMAT.md</code>), including its
                X Layer deployment notes.
              </li>
              <li>
                Official site data: <code className="mono">tapeout.net/processors.json</code> and{' '}
                <code className="mono">tapeout.net/pod/pod-taskbank.json</code>.
              </li>
              <li>
                The mining formula and the roughly 25,000-gate cap are community-published and are
                marked as such above.
              </li>
            </ul>

            <div className="docs-next">
              <Link className="btn btn-primary" href="/docs/concepts/tapeout">The layered mapping</Link>
              <Link className="btn" href="/docs/guides/verify">Verify the formats locally</Link>
            </div>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
