import { describe, expect, it } from 'vitest';
import { GET } from '../app/nft/[tokenId]/route.js';

function request(tokenId: string) {
  return GET(new Request(`http://localhost/nft/${tokenId}`), {
    params: Promise.resolve({ tokenId }),
  });
}

describe('TapeID NFT metadata route', () => {
  it('does not inherit source-project token metadata', async () => {
    const response = await request('1');
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toMatchObject({ error: 'TAPEID_NOT_DEPLOYED' });
  });

  it('accepts the full uint256 range but never invents a token', async () => {
    expect((await request('0')).status).toBe(503);
    expect((await request(`${2n ** 256n - 1n}`)).status).toBe(503);
  });

  it('rejects malformed and out-of-range token ids', async () => {
    expect((await request('not-a-number')).status).toBe(400);
    expect((await request('-1')).status).toBe(400);
    expect((await request(`${2n ** 256n}`)).status).toBe(400);
  });
});
