'use client';

import { PrivyProvider } from '@privy-io/react-auth';
import { xLayer } from 'viem/chains';
import type { ReactNode } from 'react';

/**
 * The chain is public build-time configuration because Privy is a client
 * provider. Keep it in sync with TAPEID_L2_CHAIN_ID on the API host when
 * building the site.
 */
const configuredChainId = Number(process.env.NEXT_PUBLIC_TAPEID_CHAIN_ID ?? '196');
export const nameChain = {
  ...xLayer,
  rpcUrls: { default: { http: ['https://rpc.xlayer.tech'] } },
};
if (configuredChainId !== 196) {
  // Fail at module load rather than silently creating wallets on another chain.
  throw new Error(`TapeID web is configured for X Layer 196, not chain ${configuredChainId}`);
}

const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;

/** False until a Privy app id is set at build time; every Privy UI hides. */
export const privyEnabled = Boolean(appId);

/**
 * Wraps the app in Privy when (and only when) an app id exists. Without one the
 * tree is unchanged: no script loads, no button renders, and the injected
 * wallet flow works exactly as before.
 */
export function PrivyGate({ children }: { children: ReactNode }) {
  if (!appId) return <>{children}</>;
  return (
    <PrivyProvider
      appId={appId}
      config={{
        // X first: the audience this exists for arrives from X without a
        // wallet. Email and external wallets stay available in the same modal.
        loginMethods: ['twitter', 'email', 'wallet'],
        embeddedWallets: {
          ethereum: { createOnLogin: 'all-users' },
        },
        supportedChains: [nameChain],
        defaultChain: nameChain,
        appearance: {
          theme: 'light',
          showWalletLoginFirst: false,
        },
      }}
    >
      {children}
    </PrivyProvider>
  );
}
