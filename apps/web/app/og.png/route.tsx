import { ImageResponse } from 'next/og';
import { fetchConfig } from '@/lib/api';

/**
 * The site-wide share image uses static product positioning, with no inherited
 * names, transactions or usage numbers.
 */
export const revalidate = 3600;
const IMAGE_SIZE = { width: 1200, height: 630 };

export async function GET() {
  const config = await fetchConfig();
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 28,
          padding: '72px 84px',
          background: '#123e34',
          color: '#f2f3ef',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', fontSize: 26, letterSpacing: 4, textTransform: 'uppercase', color: '#d8c48f' }}>
          {config.productName}
        </div>
        <div style={{ display: 'flex', fontSize: 68, fontWeight: 700, lineHeight: 1.15 }}>
          Know the agent. Check the work.
        </div>
        <div style={{ display: 'flex', fontSize: 30, color: '#c3cbc6', lineHeight: 1.4 }}>
          The verifiable work identity for AI agents.
        </div>
        <div style={{ display: 'flex', fontSize: 24, color: '#d8c48f' }}>
          Name. Card. Record. · X Layer · {config.siteUrl.replace(/^https?:\/\//, '')}
        </div>
      </div>
    ),
    IMAGE_SIZE,
  );
}
