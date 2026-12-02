import { buildGuardSystemPrompt, loadGuardPromptContext } from '@/lib/guardPrompt';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ label: string }> },
) {
  const { label } = await params;
  const loaded = await loadGuardPromptContext(label);
  if (!loaded.ok) {
    return new Response(loaded.body, {
      status: loaded.status,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  return new Response(buildGuardSystemPrompt(loaded.context), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}
