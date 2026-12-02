import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import type { Address, Hex } from 'viem';

import { createPostgresRepos } from '../src/repositories/postgres.js';
import { migrate, type Sql } from '../src/repositories/sql.js';

/**
 * These run against PGlite, which is real Postgres compiled to WebAssembly, so
 * the repository code is exercised by the actual schema from
 * sql/001_init.sql instead of by a mock that agrees with itself.
 */
let db: PGlite;
let repos: ReturnType<typeof createPostgresRepos>;

const OWNER = '0x603b8B1f7a0Bc152b7D0Dcd7bFfBF1f2Af115f6d' as Address;
const OTHER = '0x2A9574dE1B1C7FEa588C483d9a692b05A62e0d46' as Address;
const TX = `0x${'ab'.repeat(32)}` as Hex;

// PGlite boots a Postgres instance in WebAssembly and then applies the schema;
// that is a few seconds on its own and more when the other suites run beside
// it, so the default hook timeout is too tight.
beforeAll(async () => {
  db = new PGlite();
  const sql: Sql = {
    async query<R>(text: string, params?: unknown[]) {
      const result = await db.query<R>(text, params);
      return { rows: result.rows };
    },
  };
  await migrate(sql);
  repos = createPostgresRepos(sql);
}, 120_000);

afterAll(async () => {
  await db.close();
}, 30_000);

function newName(normalized: string, owner: Address = OWNER) {
  return {
    label: normalized,
    fullName: `${normalized}.tapeid.eth`,
    normalized,
    ownerAddress: owner,
    tier: 'free' as const,
    status: 'active' as const,
    registeredVia: 'web' as const,
    agentHost: null,
    txHash: TX,
  };
}

describe('migrations', () => {
  it('creates every table the data model describes', async () => {
    const { rows } = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables
        where table_schema = 'public' order by table_name`,
    );
    const tables = rows.map((row) => row.table_name);
    for (const expected of [
      'abuse_reports',
      'anchor_batches',
      'api_usage',
      'cards',
      'criteria',
      'names',
      'payment_bindings',
      'payment_scans',
      'payment_transfers',
      'records',
      'registration_requests',
      'reserved_names',
      'purchase_quotes',
      'sponsorship_ledger',
      'subscriptions',
    ]) {
      expect(tables).toContain(expected);
    }
  });

  it('is idempotent, so booting twice is harmless', async () => {
    const sql: Sql = {
      async query<R>(text: string, params?: unknown[]) {
        const result = await db.query<R>(text, params);
        return { rows: result.rows };
      },
    };
    await expect(migrate(sql)).resolves.toBeUndefined();
  });
});

describe('names', () => {
  it('round-trips a name', async () => {
    const inserted = await repos.names.insert(newName('aguang'));
    expect(inserted.id).toBeGreaterThan(0);
    expect(inserted.registeredAt).toBeInstanceOf(Date);

    const found = await repos.names.findByNormalized('aguang');
    expect(found?.ownerAddress).toBe(OWNER);
    expect(found?.fullName).toBe('aguang.tapeid.eth');
  });

  it('refuses a duplicate, because the schema says so', async () => {
    await repos.names.insert(newName('taken'));
    await expect(repos.names.insert(newName('taken'))).rejects.toThrow();
  });

  it('lists by owner regardless of address case', async () => {
    await repos.names.insert(newName('xiaoming'));
    const byChecksum = await repos.names.listByOwner(OWNER);
    const byLower = await repos.names.listByOwner(OWNER.toLowerCase() as Address);
    expect(byLower.map((row) => row.normalized).sort()).toEqual(
      byChecksum.map((row) => row.normalized).sort(),
    );
  });

  it('returns null rather than throwing for an unknown name', async () => {
    expect(await repos.names.findByNormalized('nobody')).toBeNull();
  });
});

describe('sponsorship ledger', () => {
  it('counts per wallet, per day and platform wide', async () => {
    const dayStart = new Date('2026-09-29T00:00:00.000Z');
    const before = await repos.sponsorship.countPlatformSince(dayStart);

    await repos.sponsorship.record({
      wallet: OWNER,
      txHash: TX,
      sponsoredAt: new Date('2026-09-29T10:00:00.000Z'),
    });
    await repos.sponsorship.record({
      wallet: OTHER,
      txHash: TX,
      sponsoredAt: new Date('2026-09-29T11:00:00.000Z'),
    });
    await repos.sponsorship.record({
      wallet: OWNER,
      txHash: TX,
      sponsoredAt: new Date('2026-09-28T11:00:00.000Z'),
    });

    expect(await repos.sponsorship.countForWalletSince(OWNER, dayStart)).toBe(1);
    expect(await repos.sponsorship.countForWalletLifetime(OWNER)).toBe(2);
    expect(await repos.sponsorship.countPlatformSince(dayStart)).toBe(before + 2);
  });
});

describe('registration requests', () => {
  const base = {
    label: 'photographer',
    requestedByHost: 'claude',
    requestedFor: 'owner@example.com',
    confirmTokenHash: 'f'.repeat(64),
    expiresAt: new Date('2026-09-29T00:15:00.000Z'),
    status: 'pending' as const,
    confirmedAt: null,
  };

  it('stores only the hashed token and can find it again', async () => {
    const id = crypto.randomUUID();
    const inserted = await repos.requests.insert({ ...base, id });
    expect(inserted.confirmTokenHash).toBe('f'.repeat(64));

    const found = await repos.requests.findById(id);
    expect(found?.requestedByHost).toBe('claude');
    expect(found?.createdAt).toBeInstanceOf(Date);
  });

  it('counts open requests per host and per subject', async () => {
    expect(await repos.requests.countOpenByHost('claude')).toBeGreaterThan(0);
    expect(await repos.requests.countOpenBySubject('OWNER@example.com')).toBeGreaterThan(0);
    expect(await repos.requests.countOpenByHost('nobody')).toBe(0);
  });

  it('marks a request confirmed and stamps the time', async () => {
    const id = crypto.randomUUID();
    await repos.requests.insert({ ...base, id, requestedFor: 'second@example.com' });
    await repos.requests.markStatus(id, 'confirmed', new Date('2026-09-29T00:05:00.000Z'));

    const found = await repos.requests.findById(id);
    expect(found?.status).toBe('confirmed');
    expect(found?.confirmedAt?.toISOString()).toBe('2026-09-29T00:05:00.000Z');
  });

  it('stops counting a request once it is no longer pending', async () => {
    const before = await repos.requests.countOpenByHost('hostx');
    const id = crypto.randomUUID();
    await repos.requests.insert({
      ...base,
      id,
      requestedByHost: 'hostx',
      requestedFor: 'x@example.com',
    });
    expect(await repos.requests.countOpenByHost('hostx')).toBe(before + 1);

    await repos.requests.markStatus(id, 'expired', new Date());
    expect(await repos.requests.countOpenByHost('hostx')).toBe(before);
  });
});

describe('purchase quotes (D19)', () => {
  const TOKEN = '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168';
  const TREASURY = '0x6BD854c3bdcD0F37dC1C8370D8B0627b8C6FE335';
  const PAYMENT = `0x${'cd'.repeat(32)}` as Hex;
  const at = new Date('2026-09-29T00:10:00.000Z');

  function newQuote(label: string, owner: Address = OWNER) {
    return {
      id: crypto.randomUUID(),
      label,
      owner,
      kind: 'tier-4' as const,
      priceUsd: 5,
      amountBaseUnits: '5000000',
      token: TOKEN,
      treasury: TREASURY,
      chainId: 4663,
      expiresAt: new Date('2026-09-29T00:40:00.000Z'),
      createdAt: new Date('2026-09-29T00:10:00.000Z'),
    };
  }

  it('inserts and finds a quote, and counts the open ones per owner', async () => {
    await repos.purchases.insertQuote(newQuote('gold'));
    const quote = await repos.purchases.insertQuote(newQuote('iron'));
    expect(await repos.purchases.countOpenByOwner(OWNER)).toBeGreaterThanOrEqual(2);
    expect(await repos.purchases.countOpenByOwner(OWNER.toLowerCase() as Address)).toBeGreaterThanOrEqual(2);

    const found = await repos.purchases.findQuote(quote.id);
    expect(found?.label).toBe('iron');
    expect(await repos.purchases.findQuote(crypto.randomUUID())).toBeNull();
  });

  it('settles a quote by binding the payment, exactly once per payment', async () => {
    const quote = await repos.purchases.insertQuote(newQuote('paid1'));
    const settled = await repos.purchases.settleQuote(quote.id, PAYMENT, at);
    expect(settled?.status).toBe('settling');
    expect(settled?.paymentTxHash).toBe(PAYMENT);

    // The same payment cannot buy a second name: unique index refuses it.
    const other = await repos.purchases.insertQuote(newQuote('paid2'));
    expect(await repos.purchases.settleQuote(other.id, PAYMENT, at)).toBeNull();

    // A settled quote itself is no longer open for settling either.
    expect(await repos.purchases.settleQuote(quote.id, `0x${'ce'.repeat(32)}` as Hex, at)).toBeNull();
  });

  it('reopens a failed register step and lets the same payment retry', async () => {
    const quote = await repos.purchases.insertQuote(newQuote('retry'));
    // A payment hash no other quote has used yet (PAYMENT is bound above).
    const retryPayment = `0x${'da'.repeat(32)}` as Hex;
    const first = await repos.purchases.settleQuote(quote.id, retryPayment, at);
    expect(first?.status).toBe('settling');

    await repos.purchases.reopenQuote(quote.id);
    const again = await repos.purchases.settleQuote(quote.id, retryPayment, at);
    expect(again?.status).toBe('settling');
    expect(again?.paymentTxHash).toBe(retryPayment);

    await repos.purchases.markSettled(quote.id, TX, at);
    const settled = await repos.purchases.findQuote(quote.id);
    expect(settled?.status).toBe('settled');
    expect(settled?.registerTxHash).toBe(TX);
  });

  it('refuses to settle an expired quote', async () => {
    const quote = await repos.purchases.insertQuote(newQuote('late'));
    const tooLate = new Date('2026-09-29T00:41:00.000Z');
    expect(await repos.purchases.settleQuote(quote.id, PAYMENT, tooLate)).toBeNull();
  });

  it('counts settled purchases per owner since a point in time', async () => {
    const since = new Date('2026-09-29T00:00:00.000Z');
    const before = await repos.purchases.countSettledForOwnerSince(OTHER, since);
    const quote = await repos.purchases.insertQuote(newQuote('counted', OTHER));
    await repos.purchases.settleQuote(quote.id, `0x${'cf'.repeat(32)}` as Hex, at);
    await repos.purchases.markSettled(quote.id, TX, at);
    expect(await repos.purchases.countSettledForOwnerSince(OTHER, since)).toBe(before + 1);
  });
});

describe('payment stamps', () => {
  const PAYMENT_ADDRESS = '0xAf975bEf5B0cC4a02C2DdF3B7fD8a2bE9e2d1A75' as Address;
  const PAYEE = '0xcccccccccccccccccccccccccccccccccccccccc' as Address;

  it('binds, rebinds atomically and unbinds', async () => {
    const first = await repos.paymentBindings.upsert({
      normalized: 'payer',
      label: 'payer',
      paymentAddress: PAYMENT_ADDRESS,
      ownerAddress: OWNER,
      txHash: TX,
      boundAt: new Date('2026-10-02T10:00:00.000Z'),
    });
    expect(first.active).toBe(true);
    expect(first.paymentAddress).toBe(PAYMENT_ADDRESS.toLowerCase());

    // A rebind retires the old row and creates a new active one.
    const second = await repos.paymentBindings.upsert({
      normalized: 'payer',
      label: 'payer',
      paymentAddress: OTHER,
      ownerAddress: OWNER,
      txHash: TX,
      boundAt: new Date('2026-10-02T11:00:00.000Z'),
    });
    expect(second.id).not.toBe(first.id);
    const active = await repos.paymentBindings.findActiveByNormalized('payer');
    expect(active?.id).toBe(second.id);
    const latest = await repos.paymentBindings.findLatestByNormalized('payer');
    expect(latest?.id).toBe(second.id);

    await repos.paymentBindings.markUnbound('payer', TX, new Date('2026-10-02T12:00:00.000Z'));
    expect(await repos.paymentBindings.findActiveByNormalized('payer')).toBeNull();
    const unbound = await repos.paymentBindings.findLatestByNormalized('payer');
    expect(unbound?.active).toBe(false);
    expect(unbound?.unboundAt).toBeInstanceOf(Date);
    expect(await repos.paymentBindings.listActive()).toHaveLength(0);
  });

  it('ensures a scan cursor once and saves progress on it', async () => {
    const binding = await repos.paymentBindings.upsert({
      normalized: 'cursor',
      label: 'cursor',
      paymentAddress: PAYMENT_ADDRESS,
      ownerAddress: OWNER,
      txHash: TX,
    });
    const scan = await repos.paymentScans.ensure(binding.id, 4663, 1000);
    expect(scan.fromBlock).toBe(1000);
    expect(scan.scanStatus).toBe('pending');

    // Second ensure is a no-op, even with a different fromBlock.
    const again = await repos.paymentScans.ensure(binding.id, 4663, 9999);
    expect(again.fromBlock).toBe(1000);

    await repos.paymentScans.saveCursor(binding.id, 4663, 1500, 'ok');
    const updated = await repos.paymentScans.get(binding.id, 4663);
    expect(updated?.lastScannedBlock).toBe(1500);
    expect(updated?.scanStatus).toBe('ok');

    await repos.paymentScans.ensure(binding.id, 8453, 400);
    await repos.paymentScans.saveCursor(binding.id, 8453, 500, 'error', 'rpc said no');
    const failed = await repos.paymentScans.get(binding.id, 8453);
    expect(failed?.scanStatus).toBe('error');
    expect(failed?.lastError).toBe('rpc said no');
  });

  it('stores transfers deduplicated and lists them back', async () => {
    const binding = await repos.paymentBindings.upsert({
      normalized: 'transferholder',
      label: 'transferholder',
      paymentAddress: PAYMENT_ADDRESS,
      ownerAddress: OWNER,
      txHash: TX,
    });
    const transfers = [
      {
        chainId: 4663,
        txHash: `0x${'01'.repeat(32)}` as Hex,
        logIndex: 0,
        from: PAYMENT_ADDRESS.toLowerCase() as Address,
        to: PAYEE,
        token: '0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168' as Address,
        valueBaseUnits: '1000000',
        blockNumber: 1100,
        timestamp: 1759360800,
      },
      {
        chainId: 8453,
        txHash: `0x${'02'.repeat(32)}` as Hex,
        logIndex: 3,
        from: PAYMENT_ADDRESS.toLowerCase() as Address,
        to: PAYEE,
        token: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as Address,
        valueBaseUnits: '250000',
        blockNumber: 2200,
        timestamp: 1759360900,
      },
    ];
    const added = await repos.paymentTransfers.insertMany(binding.id, transfers);
    expect(added).toBe(2);
    // A rescan of the same logs adds nothing.
    expect(await repos.paymentTransfers.insertMany(binding.id, transfers)).toBe(0);

    const listed = await repos.paymentTransfers.listByBinding(binding.id);
    expect(listed).toHaveLength(2);
    expect(listed[0].blockNumber).toBe(1100);
    expect(listed[1].valueBaseUnits).toBe('250000');
    expect(listed[1].timestamp).toBe(1759360900);

    await repos.paymentTransfers.deleteByBinding(binding.id);
    expect(await repos.paymentTransfers.listByBinding(binding.id)).toHaveLength(0);
  });
});
