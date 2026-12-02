import { DocsSidebar } from '@/components/DocsSidebar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'MCP tools',
  description: 'TapeID streamable HTTP MCP tools for X Layer name lookup and payment-rule evaluation.',
};
export const revalidate = 300;

const tools = [
  ['check_name', 'Local availability and policy response.'],
  ['get_profile', 'Local name, public card and record fields; absent data stays absent.'],
  ['draft_card', 'A validated, unpublished ERC-8004 card draft.'],
  ['request_name', 'A development registration request and owner-confirmation link.'],
  ['get_status', 'The state of that local request.'],
  ['prepare_registration', 'An EIP-712 payload for a local test registration.'],
  ['submit_registration', 'A local-chain test mint when correctly configured.'],
  ['prepare_card', 'A personal_sign card payload.'],
  ['submit_card', 'A local development card write.'],
  ['prepare_purchase', 'Payment test code only; TapeID purchases are disabled.'],
  ['submit_purchase', 'Payment test code only; no sale or treasury is live.'],
  ['check_passport', 'Development payment data; payment stamps are disabled in TapeID.'],
  ['prepare_payment_address', 'A payment-address binding payload for tests.'],
  ['submit_payment_address', 'A local binding write; no public payment service exists.'],
  ['get_package_templates', 'Available circuit definitions and exact input/output layouts.'],
  ['get_identity_package', 'Every circuit attached to a name.'],
  ['evaluate_package_action', 'Ask the active circuits for allow, ask, deny or unproven.'],
  ['preview_rule_change', 'Turn a bounded sentence into a reviewable signed-card diff.'],
];

export default async function McpPage() {
  const config = await fetchConfig();
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <div className="docs-layout">
          <DocsSidebar />
          <main className="docs-main">
            <h1 className="h2">MCP tools</h1>
            <p className="docs-lede">
              Public endpoint <code className="mono">{config.siteUrl}/mcp</code>, streamable HTTP.
              Eighteen tools are exposed. Read-only evaluation is live; state-changing tools still
              require their configured contracts, signer and payment rail.
            </p>
            <table className="docs-table">
              <thead><tr><th>Tool</th><th>Development behavior</th></tr></thead>
              <tbody>{tools.map(([name, description]) => (
                <tr key={name}><td><code>{name}</code></td><td>{description}</td></tr>
              ))}</tbody>
            </table>
            <p>
              Do not report a prepared action as an on-chain result. A tool that only drafts or
              simulates must be described as such until a transaction hash and receipt are returned.
            </p>

            <h2 id="signer" className="h3">Agent signer</h2>
            <p>
              The signer source provides <code className="mono">wallet_address</code>,{' '}
              <code className="mono">sign_registration</code>, <code className="mono">sign_card</code>{' '}
              and <code className="mono">guard_payment</code>
              for explicitly configured use. The public evaluation endpoint remains available even
              when the hosted signer is disabled. A wallet that does not use the signer can bypass
              enforcement; the evaluation alone is evidence, not a firewall.
            </p>
          </main>
        </div>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
