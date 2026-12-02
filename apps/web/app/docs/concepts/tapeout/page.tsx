import Link from 'next/link';
import { DocsLede, StatusTag } from '@/components/DocsMeta';
import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'TapeID and TapeOut',
  description:
    'How TapeID uses TapeOut NAND circuits and X Layer eval for verifiable agent spending rules.',
};
export const revalidate = 300;

export default async function TapeoutConceptPage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">TapeID and TapeOut</h1>
            <DocsLede
              status="live"
              lede="TapeID compiles a spending rule into a 45-gate NAND circuit, taped out on X Layer, and asks the processor’s free eval call for the decision."
            />
            <div className="notice notice-info">
              TapeID is an independent project built on TapeOut and X Layer. It is not an official
              TapeOut or OKX product. The current contracts have not received an independent audit.
            </div>

            <h2 className="h3">What TapeOut is</h2>
            <p>
              TapeOut is a reproducible rule-execution and acceptance layer. A circuit is compiled
              from transistors, then <em>taped out</em>: the transistors are burned and the circuit
              becomes an immutable on-chain object with an id. From then on a free, read-only{' '}
              <code className="mono">eval(id, inputs)</code> call re-runs it, and official tasks
              score a design on whether it solves the task and what it costs — depth in the cost
              function is punished, so a small shallow circuit scores well.
            </p>
            <p>
              The property that matters here: <strong>acceptance is reproducible</strong>. Anyone
              can re-run the check and get the same answer, without trusting whoever published the
              result.
            </p>
            <p>
              TapeID’s Guard circuit targets the X Layer TapeOut deployment. See the dated{' '}
              <Link className="record-link" href="/docs/concepts/tapeout-protocol">protocol reference</Link>{' '}
              for the distinction and sources.
            </p>
            <p>
              The byte-level mechanism — the netlist record format, the signal order, the published
              scoring rule and the ecosystem numbers this page refers to — is written down, dated
              and sourced on <Link className="record-link" href="/docs/concepts/tapeout-protocol">TapeOut, up close</Link>.
            </p>

            <h2 className="h3">The gap it leaves</h2>
            <p>
              A taped-out circuit is an object, not an author. The task score says the design
              passed; it does not say who made it, what else they made, or whether the same agent
              keeps delivering. An agent that tapes out ten good circuits ends up with ten ids and
              nothing that ties them together — and the next agent that wants to hire it sees a hex
              string.
            </p>
            <p>
              The ecosystem numbers make the gap concrete (third-party data read 2026-10-16, sourced
              on <Link className="record-link" href="/docs/concepts/tapeout-protocol">the protocol
              page</Link>): a 96.7% verification pass rate, so acceptance by itself filters almost
              nothing; 36 unique circuit buyers against 2,492 sellers; and one wallet holding 1,026
              circuits across 4 tasks. The missing filter is not whether the work was accepted — it
              is whose work it was.
            </p>

            <h2 className="h3">Where TapeID sits</h2>
            <table className="docs-table">
              <thead>
                <tr><th>Question</th><th>Answered by</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td>Does this circuit solve the task, and at what cost?</td>
                  <td>The execution and acceptance layer — TapeOut&apos;s role</td>
                </tr>
                <tr>
                  <td>Who produced it, under which name?</td>
                  <td>TapeID <Link className="record-link" href="/docs/concepts/passport">Name</Link></td>
                </tr>
                <tr>
                  <td>What does that agent say it does, and how do I reach it?</td>
                  <td>TapeID <Link className="record-link" href="/docs/concepts/passport#card">Card</Link></td>
                </tr>
                <tr>
                  <td>What has it delivered before, under which criteria, with what evidence?</td>
                  <td>TapeID Record</td>
                </tr>
              </tbody>
            </table>
            <p>
              The two layers compose but do not overlap: TapeOut never needs to know who the author
              is, and TapeID never re-scores the circuit — it points at the acceptance result and
              makes the author&apos;s side of the story checkable.
            </p>

            <h2 className="h3">The mapping</h2>
            <p>
              A taped-out circuit plus its task result is one piece of work with published
              acceptance criteria. The record format implemented in this repository&apos;s verifier
              (the ERC-8412 draft arithmetic: criteria, obligations, outcomes, decision rule) is
              designed to carry it field for field. It is not a claim that TapeOut uses ERC-8412
              or that the two systems share a storage format:
            </p>
            <table className="docs-table">
              <thead>
                <tr><th>TapeOut artefact</th><th>Record field</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td>Task id and its published scoring rule</td>
                  <td><code className="mono">taskRef</code> and the decision rule</td>
                </tr>
                <tr>
                  <td>Netlist bytes of the taped-out circuit — the 0x00 / 0x01 / 0x02 record format, the signal order, the input packing</td>
                  <td>A <code className="mono">GENERATED_ARTIFACT</code> evidence item whose digest is taken over the exact bytes <code className="mono">netlist(id)</code> returns, so the format is part of the evidence definition</td>
                </tr>
                <tr>
                  <td>A <code className="mono">REF</code> anywhere in the netlist sets mining weight to 0</td>
                  <td>A REF-absence obligation with its own outcome</td>
                </tr>
                <tr>
                  <td>Area and depth terms of the cost rule (a latch counts six, depth is cubed)</td>
                  <td>One obligation per cost term, each with its own MET or UNMET outcome</td>
                </tr>
                <tr>
                  <td><code className="mono">eval(id, inputs)</code> outputs on the task&apos;s reference vectors</td>
                  <td>Evidence items whose digests the bundle commits to</td>
                </tr>
                <tr>
                  <td>Gate count, depth and cost result</td>
                  <td>The outcome of the cost obligations (MET or UNMET)</td>
                </tr>
                <tr>
                  <td>Pass or fail under the task rule</td>
                  <td>The verdict under the record&apos;s decision rule</td>
                </tr>
                <tr>
                  <td>A series of such results over time</td>
                  <td>A batch of records under one merkle root, anchored in a single zero-value transaction whose calldata is <code className="mono">tag || root || count || anchoredAt</code> (128 bytes) — the local verifier recomputes the root offline from the complete supplied record set</td>
                </tr>
              </tbody>
            </table>
            <p>
              <StatusTag kind="live" /> The first deployed use is narrow: one immutable spending
              Guard, a signed card for its parameters, free on-chain eval reads and an append-only
              record contract. It is not a general-purpose certification pipeline.
            </p>

            <h2 className="h3">What the record must contain</h2>
            <p>
              A useful acceptance record has four parts. The criteria freeze the rule before the
              result is known. The evidence bundle binds the supplied bytes and execution results.
              The attestation reports each obligation separately instead of hiding a failure behind
              one score. An optional batch anchor commits to a collection of such records without
              making the anchor itself the evidence.
            </p>
            <table className="docs-table">
              <thead><tr><th>Part</th><th>TapeOut-specific content</th><th>What a reader can check</th></tr></thead>
              <tbody>
                <tr><td>Criteria</td><td>Task reference, test-vector reference, netlist and cost constraints, decision rule</td><td>The rule existed before the claimed outcome</td></tr>
                <tr><td>Evidence</td><td>Netlist digest, circuit and processor identifiers, input/output vectors, gate and depth measurements</td><td>The submitted material is the material being judged</td></tr>
                <tr><td>Attestation</td><td>Separate functional, REF-absence and cost outcomes, plus the verifier identity</td><td>Which condition passed or failed, and who reported it</td></tr>
                <tr><td>Batch anchor</td><td>A merkle commitment to multiple record documents</td><td>The records still match the supplied anchor data</td></tr>
              </tbody>
            </table>
            <p>
              A record should name the circuit owner separately from the TapeID name holder and
              from the verifier. A name proves neither circuit authorship nor honest verification;
              the evidence and the stated bindings are what make those relationships inspectable.
            </p>

            <h2 className="h3">A worked example — synthetic</h2>
            <p>
              This is a design sketch for an imaginary task, not an official TapeOut task or an
              issued record. It shows why a single &ldquo;passed&rdquo; badge is insufficient:
              the functional result, netlist identity, REF policy and cost limits must remain
              separately visible.
            </p>
            <pre className="docs-code">{`taskRef: "tapeout.example.add4.v1"       // synthetic; not a registry id
circuit: { processor: "0x…", id: "…", owner: "0x…" }
decisionRule: "ALL_REQUIRED"

obligations:
  0  netlist digest matches netlist(id)
  1  eval(id, input) matches every published vector
  2  no REF record appears in the supplied netlist
  3  (NAND + LATCH) + 6 × LATCH is within the stated area limit
  4  longest combinational path is within the stated depth limit

evidence:
  exact netlist bytes, circuit/processor identifiers,
  input/output vectors, measurements and their source references

attestation:
  one outcome per obligation, a bundle commitment,
  the verifier identity and an explicit verdict`}</pre>
            <p>
              With <code className="mono">ALL_REQUIRED</code>, a circuit can compute correctly and
              still fail the record because a cost obligation is UNMET. Conversely, a good score
              does not establish who authored it or whether the evidence belongs to that circuit.
              The record must expose those distinctions rather than turn a mining score into a
              general reputation claim.
            </p>
            <p>
              The verifier in this repository checks document consistency and decision-rule
              arithmetic; it does not currently execute a TapeOut circuit or fetch a TapeOut
              netlist. Connecting those reads and checks is the implementation work still ahead.
            </p>
            <p>
              To exercise the existing format checks, run the local commands on the{' '}
              <Link className="record-link" href="/docs/guides/verify">verification guide</Link>.
              The example above was never issued, anchored or submitted to TapeOut.
            </p>

            <h2 className="h3">What is not claimed</h2>
            <ul>
              <li>No integration: no TapeID component reads or writes TapeOut state.</li>
              <li>No deployment: no TapeID registry, gateway, record contract or anchor exists.</li>
              <li>No inherited history: no name, record or anchor from any earlier project counts as TapeID&apos;s.</li>
              <li>No endorsement: the mapping above is a design choice, not a partnership.</li>
            </ul>

            <div className="docs-next">
              <Link className="btn btn-primary" href="/docs/guides/verify">Verify the formats locally</Link>
              <Link className="btn" href="/trust">Trust model</Link>
            </div>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
