import { RulesFlow } from '@/components/RulesFlow';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';

export const metadata = {
  title: 'Rule certificate',
  description:
    'Tape out a spending rule for your agent as a 45-gate NAND circuit on X Layer, publish it on your name card, and let anyone evaluate every payment against it.',
};

export default async function RulesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [config, params] = await Promise.all([fetchConfig(), searchParams]);
  const name = typeof params.name === 'string' ? params.name : '';
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <main className="narrow">
          <h1 className="h2">Rule certificate</h1>
          <p className="body-2" style={{ fontSize: 16 }}>
            Write down how your agent may spend, as a circuit on chain. Anyone can then replay your
            wallet&rsquo;s real payments through it and see whether the agent kept its word. The
            evaluate endpoint reads the circuit with X Layer <span className="mono">eval()</span>;
            only the TapeID signer or a supported smart account can refuse to sign when the answer
            is <span className="mono">ask</span> or <span className="mono">deny</span>.
          </p>
          <RulesFlow config={config} initialName={name} />
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
