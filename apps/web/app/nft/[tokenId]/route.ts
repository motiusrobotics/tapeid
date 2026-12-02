export const dynamic = 'force-dynamic';

/**
 * TapeID has no NFT registry. Do not resolve token ids against the source
 * project's contracts or return their names as TapeID metadata.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ tokenId: string }> }) {
  const { tokenId } = await params;
  try {
    const value = BigInt(tokenId);
    if (value < 0n || value >= 1n << 256n) throw new Error('outside uint256');
  } catch {
    return new Response('not a token id', { status: 400 });
  }
  return Response.json(
    { error: 'TAPEID_NOT_DEPLOYED', message: 'TapeID has no deployed name registry or NFT metadata.' },
    { status: 503, headers: { 'cache-control': 'no-store' } },
  );
}
