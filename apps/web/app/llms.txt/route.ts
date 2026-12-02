import { fetchConfig } from '@/lib/api';
import { buildLLMsText } from '@/lib/llms';

export const revalidate = 300;

export async function GET() {
  const config = await fetchConfig();
  return new Response(buildLLMsText(config), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=300, stale-while-revalidate=3600',
    },
  });
}
