import { fetchConfig } from '@/lib/api';

export const revalidate = 300;

export async function GET() {
  const config = await fetchConfig();
  const site = config.siteUrl.replace(/\/$/, '');
  return Response.json(
    {
      version: '1.0',
      service: config.productName,
      network: {
        name: 'X Layer',
        chainId: 196,
        production: true,
      },
      skills: [
        {
          name: 'tapeid-agent',
          version: '0.4.0',
          description:
            'Inspect TapeID names, evaluate Guard circuits on X Layer, and prepare a paid Circuit NFT package only after explicit confirmation.',
          entrypoint: `${site}/skills/tapeid-agent/SKILL.md`,
          archive: `${site}/skills/tapeid-agent.zip`,
          instructions: `${site}/skills`,
          requiredRuntime: 'Node.js 20 or newer',
          dependencies: ['viem@2.56.9'],
          capabilities: [
            'name lookup',
            'balance lookup',
            'name availability',
            'payment evaluation',
            'paid package quote',
            'identity card publication',
          ],
          security: {
            browserWalletRequired: false,
            localKeyFileAccepted: true,
            privateKeyInPromptAccepted: false,
            defaultStateChange: 'dry-run',
            mainnetAllowed: true,
          },
        },
      ],
    },
    {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'public, max-age=300, stale-while-revalidate=3600',
      },
    },
  );
}
