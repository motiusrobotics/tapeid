import { ClaimFlow } from '@/components/ClaimFlow';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';
import { getLocale } from '@/lib/locale-server';

export const metadata = {
  title: 'Claim a free TapeID name',
  description:
    'Claim one free long TapeID name by signing with a wallet and verifying the current X campaign from the same account.',
};

export default async function ClaimPage({
  searchParams,
}: {
  searchParams: Promise<{ label?: string; requestId?: string; token?: string; certificate?: string }>;
}) {
  const [config, params, locale] = await Promise.all([fetchConfig(), searchParams, getLocale()]);
  const isConfirm = Boolean(params.requestId);

  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} expectedChainIds={[config.chain.chainId, 1]} />
        <main className="narrow">
          <ClaimFlow
            config={config}
            mode={isConfirm ? 'confirm' : 'direct'}
            initialLabel={params.label ?? ''}
            requestId={params.requestId ?? null}
            confirmToken={params.token ?? null}
            certificate={params.certificate && /^[0-9]{1,30}$/.test(params.certificate) ? params.certificate : null}
            locale={locale}
          />
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
