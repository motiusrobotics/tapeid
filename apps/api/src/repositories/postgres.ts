import type { Address, Hex } from 'viem';
import type {
  CardVersion,
  CardsRepo,
  CertificationIntent,
  CertificationIntentsRepo,
  CertificateBonus,
  CertificateBonusRepo,
  InvitationClaim,
  InvitationClaimsRepo,
  NamesRepo,
  NewRegistry,
  PackageQuote,
  PackageQuoteCircuit,
  PackageQuotesRepo,
  PaymentBinding,
  PaymentBindingsRepo,
  PaymentScan,
  PaymentScansRepo,
  PaymentTransfersRepo,
  PurchaseQuote,
  PurchaseRepo,
  PurchaseQuoteStatus,
  RegistrationRequest,
  RegistrationRequestRepo,
  RegistrationRequestStatus,
  Registry,
  SponsorshipEntry,
  SponsorshipRepo,
  StoredPaymentTransfer,
  XActivation,
  XActivationsRepo,
} from '../deps.js';
import type { Sql } from './sql.js';

interface NameRow {
  id: string;
  label: string;
  full_name: string;
  normalized: string;
  owner_address: string;
  tier: string;
  status: string;
  registered_at: Date | string;
  registered_via: string;
  agent_host: string | null;
  tx_hash: string | null;
}

interface RequestRow {
  id: string;
  label: string;
  requested_by_host: string | null;
  requested_for: string;
  confirm_token_hash: string;
  expires_at: Date | string;
  status: string;
  created_at: Date | string;
  confirmed_at: Date | string | null;
}

interface PurchaseQuoteRow {
  id: string;
  label: string;
  owner_address: string;
  kind: string;
  price_usd: string;
  amount_base_units: string;
  token: string;
  treasury: string;
  chain_id: number;
  status: string;
  payment_tx_hash: string | null;
  register_tx_hash: string | null;
  expires_at: Date | string;
  created_at: Date | string;
  settled_at: Date | string | null;
}

function toPurchaseQuote(row: PurchaseQuoteRow): PurchaseQuote {
  return {
    id: row.id,
    label: row.label,
    owner: row.owner_address as Address,
    kind: row.kind as PurchaseQuote['kind'],
    priceUsd: Number(row.price_usd),
    amountBaseUnits: row.amount_base_units,
    token: row.token as Address,
    treasury: row.treasury as Address,
    chainId: Number(row.chain_id),
    status: row.status as PurchaseQuoteStatus,
    paymentTxHash: (row.payment_tx_hash as Hex | null) ?? null,
    registerTxHash: (row.register_tx_hash as Hex | null) ?? null,
    expiresAt: new Date(row.expires_at),
    createdAt: new Date(row.created_at),
  };
}

function toRegistry(row: NameRow): Registry {
  return {
    id: Number(row.id),
    label: row.label,
    fullName: row.full_name,
    normalized: row.normalized,
    ownerAddress: row.owner_address as Address,
    tier: row.tier as Registry['tier'],
    status: row.status as Registry['status'],
    registeredAt: new Date(row.registered_at),
    registeredVia: row.registered_via as Registry['registeredVia'],
    agentHost: row.agent_host,
    txHash: (row.tx_hash as Hex | null) ?? null,
  };
}

function toRequest(row: RequestRow): RegistrationRequest {
  return {
    id: row.id,
    label: row.label,
    requestedByHost: row.requested_by_host,
    requestedFor: row.requested_for,
    confirmTokenHash: row.confirm_token_hash,
    expiresAt: new Date(row.expires_at),
    status: row.status as RegistrationRequestStatus,
    createdAt: new Date(row.created_at),
    confirmedAt: row.confirmed_at ? new Date(row.confirmed_at) : null,
  };
}

/**
 * Postgres implementation of the three repositories.
 *
 * Everything here is an index over chain state, never a source of truth: when
 * the two disagree the chain wins and a reconciliation job repairs the row.
 */
export function createPostgresRepos(sql: Sql): {
  names: NamesRepo;
  sponsorship: SponsorshipRepo;
  requests: RegistrationRequestRepo;
  cards: CardsRepo;
  invitationClaims: InvitationClaimsRepo;
  xActivations: XActivationsRepo;
  certificateBonuses: CertificateBonusRepo;
  purchases: PurchaseRepo;
  packageQuotes: PackageQuotesRepo;
  certificationIntents: CertificationIntentsRepo;
  paymentBindings: PaymentBindingsRepo;
  paymentScans: PaymentScansRepo;
  paymentTransfers: PaymentTransfersRepo;
} {
  const names: NamesRepo = {
    async findByNormalized(normalized) {
      const { rows } = await sql.query<NameRow>(
        'select * from names where normalized = $1 limit 1',
        [normalized],
      );
      return rows[0] ? toRegistry(rows[0]) : null;
    },

    async listByOwner(owner) {
      const { rows } = await sql.query<NameRow>(
        'select * from names where lower(owner_address) = lower($1) order by registered_at',
        [owner],
      );
      return rows.map(toRegistry);
    },

    async insert(record: NewRegistry) {
      const { rows } = await sql.query<NameRow>(
        `insert into names
           (label, full_name, normalized, owner_address, tier, status,
            registered_via, agent_host, tx_hash, registered_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9, coalesce($10, now()))
         returning *`,
        [
          record.label,
          record.fullName,
          record.normalized,
          record.ownerAddress,
          record.tier,
          record.status,
          record.registeredVia,
          record.agentHost,
          record.txHash,
          record.registeredAt ?? null,
        ],
      );
      return toRegistry(rows[0]);
    },

    async listAll() {
      const { rows } = await sql.query<NameRow>('select * from names order by registered_at');
      return rows.map(toRegistry);
    },

    async updateOwner(normalized, ownerAddress) {
      const { rows } = await sql.query<NameRow>(
        `update names
            set owner_address = $2, status = 'active'
          where normalized = $1
          returning *`,
        [normalized, ownerAddress],
      );
      return rows[0] ? toRegistry(rows[0]) : null;
    },
  };

  const sponsorship: SponsorshipRepo = {
    async countForWalletSince(wallet, since) {
      const { rows } = await sql.query<{ count: string }>(
        `select count(*)::text as count from sponsorship_ledger
         where lower(wallet_address) = lower($1) and sponsored_at >= $2 and not paid`,
        [wallet, since],
      );
      return Number(rows[0]?.count ?? 0);
    },

    async countForWalletLifetime(wallet) {
      const { rows } = await sql.query<{ count: string }>(
        `select count(*)::text as count from sponsorship_ledger
         where lower(wallet_address) = lower($1) and not paid`,
        [wallet],
      );
      return Number(rows[0]?.count ?? 0);
    },

    async countPlatformSince(since) {
      const { rows } = await sql.query<{ count: string }>(
        'select count(*)::text as count from sponsorship_ledger where sponsored_at >= $1 and not paid',
        [since],
      );
      return Number(rows[0]?.count ?? 0);
    },

    async countPlatformLifetime() {
      const { rows } = await sql.query<{ count: string }>(
        'select count(*)::text as count from sponsorship_ledger where not paid',
      );
      return Number(rows[0]?.count ?? 0);
    },

    async record(entry: SponsorshipEntry) {
      await sql.query(
        `insert into sponsorship_ledger
           (name_id, wallet_address, tx_hash, gas_cost_wei, sponsored_at, paid)
         values ($1,$2,$3,$4, coalesce($5, now()), $6)`,
        [
          entry.nameId ?? null,
          entry.wallet,
          entry.txHash,
          entry.gasCostWei ?? null,
          entry.sponsoredAt ?? null,
          entry.paid ?? false,
        ],
      );
    },
  };

  const requests: RegistrationRequestRepo = {
    async insert(record) {
      const { rows } = await sql.query<RequestRow>(
        `insert into registration_requests
           (id, label, requested_by_host, requested_for, confirm_token_hash,
            expires_at, status, confirmed_at, created_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8, coalesce($9, now()))
         returning *`,
        [
          record.id,
          record.label,
          record.requestedByHost,
          record.requestedFor,
          record.confirmTokenHash,
          record.expiresAt,
          record.status,
          record.confirmedAt,
          record.createdAt ?? null,
        ],
      );
      return toRequest(rows[0]);
    },

    async findById(id) {
      const { rows } = await sql.query<RequestRow>(
        'select * from registration_requests where id = $1 limit 1',
        [id],
      );
      return rows[0] ? toRequest(rows[0]) : null;
    },

    async countOpenByHost(host) {
      const { rows } = await sql.query<{ count: string }>(
        `select count(*)::text as count from registration_requests
         where status = 'pending' and requested_by_host = $1`,
        [host],
      );
      return Number(rows[0]?.count ?? 0);
    },

    async countOpenBySubject(subject) {
      const { rows } = await sql.query<{ count: string }>(
        `select count(*)::text as count from registration_requests
         where status = 'pending' and lower(requested_for) = lower($1)`,
        [subject],
      );
      return Number(rows[0]?.count ?? 0);
    },

    async markStatus(id, status, at) {
      await sql.query(
        `update registration_requests
            set status = $2,
                confirmed_at = case when $2 = 'confirmed' then $3 else confirmed_at end
          where id = $1`,
        [id, status, at],
      );
    },
  };

  const cards: CardsRepo = {
    async addVersion(input) {
      // version is computed in SQL so two concurrent publishes cannot both
      // claim the same number.
      const { rows } = await sql.query<{
        id: string;
        name_id: string;
        version: number;
        content_hash: string;
        visibility: Record<string, string>;
        ipfs_cid: string | null;
        created_at: Date | string;
      }>(
        `insert into cards (name_id, version, content_hash, visibility, ipfs_cid, created_at)
         values (
           $1,
           coalesce((select max(version) from cards where name_id = $1), 0) + 1,
           $2, $3, $4, coalesce($5, now())
         )
         returning *`,
        [
          input.nameId,
          input.contentHash,
          JSON.stringify(input.visibility),
          input.ipfsCid ?? null,
          input.createdAt ?? null,
        ],
      );
      const row = rows[0];
      return {
        id: Number(row.id),
        nameId: Number(row.name_id),
        version: Number(row.version),
        contentHash: row.content_hash,
        visibility: row.visibility,
        ipfsCid: row.ipfs_cid,
        createdAt: new Date(row.created_at),
      } satisfies CardVersion;
    },

    async listVersions(nameId) {
      const { rows } = await sql.query<{
        id: string;
        name_id: string;
        version: number;
        content_hash: string;
        visibility: Record<string, string>;
        ipfs_cid: string | null;
        created_at: Date | string;
      }>('select * from cards where name_id = $1 order by version desc', [nameId]);
      return rows.map((row) => ({
        id: Number(row.id),
        nameId: Number(row.name_id),
        version: Number(row.version),
        contentHash: row.content_hash,
        visibility: row.visibility,
        ipfsCid: row.ipfs_cid,
        createdAt: new Date(row.created_at),
      }));
    },
  };

  // Unlike the other tables here, this one is not an index over chain state: it
  // is the record that an invitation was spent, and the chain cannot say that.
  // on conflict do nothing: the first write wins, so a claim cannot be rewritten.
  const certificateBonuses: CertificateBonusRepo = {
    async findByCircuit(processor, circuitId) {
      const { rows } = await sql.query<{
        processor: string;
        circuit_id: string;
        wallet_address: string;
        claimed_label: string;
        tx_hash: string | null;
        claimed_at: Date | string;
      }>('select * from certificate_bonuses where processor = lower($1) and circuit_id = $2 limit 1', [
        processor,
        circuitId,
      ]);
      const row = rows[0];
      if (!row) return null;
      return {
        processor: row.processor,
        circuitId: row.circuit_id,
        wallet: row.wallet_address as Address,
        claimedLabel: row.claimed_label,
        txHash: (row.tx_hash as Hex | null) ?? null,
        claimedAt: new Date(row.claimed_at),
      } satisfies CertificateBonus;
    },
    async markClaimed(bonus) {
      await sql.query(
        `insert into certificate_bonuses (processor, circuit_id, wallet_address, claimed_label, tx_hash, claimed_at)
         values (lower($1),$2,$3,$4,$5, coalesce($6, now()))
         on conflict (processor, circuit_id) do nothing`,
        [bonus.processor, bonus.circuitId, bonus.wallet, bonus.claimedLabel, bonus.txHash, bonus.claimedAt],
      );
    },
    async count() {
      const { rows } = await sql.query<{ n: string | number }>('select count(*) as n from certificate_bonuses');
      return Number(rows[0]?.n ?? 0);
    },
  };

  const invitationClaims: InvitationClaimsRepo = {
    async findByWallet(wallet) {
      const { rows } = await sql.query<{
        wallet_address: string;
        claimed_label: string;
        tx_hash: string | null;
        claimed_at: Date | string;
      }>(
        'select * from invitation_claims where lower(wallet_address) = lower($1) limit 1',
        [wallet],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        wallet: row.wallet_address as Address,
        claimedLabel: row.claimed_label,
        txHash: (row.tx_hash as Hex | null) ?? null,
        claimedAt: new Date(row.claimed_at),
      };
    },

    async markClaimed(claim) {
      await sql.query(
        `insert into invitation_claims (wallet_address, claimed_label, tx_hash, claimed_at)
         values ($1,$2,$3, coalesce($4, now()))
         on conflict (wallet_address) do nothing`,
        [claim.wallet, claim.claimedLabel, claim.txHash, claim.claimedAt],
      );
    },

    async listClaimedWallets() {
      const { rows } = await sql.query<{ wallet: string }>(
        'select lower(wallet_address) as wallet from invitation_claims',
      );
      return rows.map((row) => row.wallet);
    },
  };

  const xActivations: XActivationsRepo = {
    async reserve(input) {
      await sql.query(
        "delete from x_activations where status = 'reserved' and created_at < now() - interval '30 minutes'",
      );
      const { rows } = await sql.query<{
        x_handle: string;
        post_id: string;
        post_url: string;
        wallet_address: string;
        label: string;
        tx_hash: string | null;
        status: string;
        created_at: Date | string;
        completed_at: Date | string | null;
      }>(
        `with inserted as (
           insert into x_activations
             (x_handle, post_id, post_url, wallet_address, label, status)
           values ($1,$2,$3,$4,$5,'reserved')
           on conflict do nothing
           returning *
         )
         select * from inserted
         union all
         select * from x_activations
          where x_handle = $1 and post_id = $2
            and lower(wallet_address) = lower($3) and label = $4
            and status = 'reserved'
            and created_at >= now() - interval '30 minutes'
         limit 1`,
        [input.xHandle, input.postId, input.postUrl, input.wallet, input.label],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        xHandle: row.x_handle,
        postId: row.post_id,
        postUrl: row.post_url,
        wallet: row.wallet_address as Address,
        label: row.label,
        txHash: row.tx_hash as Hex | null,
        status: row.status as XActivation['status'],
        createdAt: new Date(row.created_at),
        completedAt: row.completed_at ? new Date(row.completed_at) : null,
      };
    },
    async findByPost(input) {
      const { rows } = await sql.query<{
        x_handle: string;
        post_id: string;
        post_url: string;
        wallet_address: string;
        label: string;
        tx_hash: string | null;
        status: string;
        created_at: Date | string;
        completed_at: Date | string | null;
      }>(
        `select * from x_activations
          where post_id = $1 and lower(wallet_address) = lower($2)
          limit 1`,
        [input.postId, input.wallet],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        xHandle: row.x_handle,
        postId: row.post_id,
        postUrl: row.post_url,
        wallet: row.wallet_address as Address,
        label: row.label,
        txHash: row.tx_hash as Hex | null,
        status: row.status as XActivation['status'],
        createdAt: new Date(row.created_at),
        completedAt: row.completed_at ? new Date(row.completed_at) : null,
      };
    },
    async complete(input) {
      await sql.query(
        `update x_activations
            set status = 'complete', tx_hash = $4, completed_at = $5
          where x_handle = $1 and post_id = $2 and lower(wallet_address) = lower($3)`,
        [input.xHandle, input.postId, input.wallet, input.txHash, input.at],
      );
    },
    async release(input) {
      await sql.query(
        `delete from x_activations
          where x_handle = $1 and post_id = $2
            and lower(wallet_address) = lower($3) and status = 'reserved'`,
        [input.xHandle, input.postId, input.wallet],
      );
    },
    async findByLabel(label) {
      const { rows } = await sql.query<{
        x_handle: string;
        post_id: string;
        post_url: string;
        wallet_address: string;
        label: string;
        tx_hash: string | null;
        status: string;
        created_at: Date | string;
        completed_at: Date | string | null;
      }>(
        'select * from x_activations where label = $1 order by created_at desc limit 1',
        [label],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        xHandle: row.x_handle,
        postId: row.post_id,
        postUrl: row.post_url,
        wallet: row.wallet_address as Address,
        label: row.label,
        txHash: row.tx_hash as Hex | null,
        status: row.status as XActivation['status'],
        createdAt: new Date(row.created_at),
        completedAt: row.completed_at ? new Date(row.completed_at) : null,
      };
    },
    async countComplete() {
      const { rows } = await sql.query<{ count: string }>(
        "select count(*)::text as count from x_activations where status = 'complete'",
      );
      return Number(rows[0]?.count ?? 0);
    },
    async countCompleteSince(since) {
      const { rows } = await sql.query<{ count: string }>(
        "select count(*)::text as count from x_activations where status = 'complete' and completed_at >= $1",
        [since],
      );
      return Number(rows[0]?.count ?? 0);
    },
  };

  // D19: paid purchase rail. settleQuote is the double-spend guard: the
  // conditional UPDATE plus the UNIQUE index on payment_tx_hash means a
  // payment hash can only ever bind to one quote, even under concurrent calls.
  const purchases: PurchaseRepo = {
    async insertQuote(input) {
      const { rows } = await sql.query<PurchaseQuoteRow>(
        `insert into purchase_quotes
           (id, label, owner_address, kind, price_usd, amount_base_units,
            token, treasury, chain_id, status, expires_at, created_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'open',$10, coalesce($11, now()))
         returning *`,
        [
          input.id,
          input.label,
          input.owner,
          input.kind,
          input.priceUsd,
          input.amountBaseUnits,
          input.token,
          input.treasury,
          input.chainId,
          input.expiresAt,
          input.createdAt ?? null,
        ],
      );
      return toPurchaseQuote(rows[0]);
    },

    async findQuote(id) {
      const { rows } = await sql.query<PurchaseQuoteRow>(
        'select * from purchase_quotes where id = $1 limit 1',
        [id],
      );
      return rows[0] ? toPurchaseQuote(rows[0]) : null;
    },

    async countOpenByOwner(owner) {
      const { rows } = await sql.query<{ count: string }>(
        `select count(*)::text as count from purchase_quotes
         where status = 'open' and lower(owner_address) = lower($1)`,
        [owner],
      );
      return Number(rows[0]?.count ?? 0);
    },

    async settleQuote(id, paymentTxHash, at) {
      try {
        // The `case` keeps a retried submit (after reopenQuote) from
        // rewriting payment_tx_hash with the value it already holds — a fresh
        // index insert trips the unique check even when nothing changed. The
        // where clause also refuses to bind a *different* payment to a
        // reopened quote: the first payment stays the owner of that quote.
        const { rows } = await sql.query<PurchaseQuoteRow>(
          `update purchase_quotes
              set status = 'settling',
                  payment_tx_hash = case when payment_tx_hash is null then $2 else payment_tx_hash end
            where id = $1 and status = 'open' and expires_at > $3
              and (payment_tx_hash is null or payment_tx_hash = $2)
            returning *`,
          [id, paymentTxHash, at],
        );
        return rows[0] ? toPurchaseQuote(rows[0]) : null;
      } catch (error) {
        // Unique violation on payment_tx_hash: this payment already bought something.
        if (isUniqueViolation(error)) return null;
        throw error;
      }
    },

    async reopenQuote(id) {
      await sql.query(
        `update purchase_quotes set status = 'open'
          where id = $1 and status = 'settling'`,
        [id],
      );
    },

    async markSettled(id, registerTxHash, at) {
      await sql.query(
        `update purchase_quotes
            set status = 'settled', register_tx_hash = $2, settled_at = $3
          where id = $1`,
        [id, registerTxHash, at],
      );
    },

    async markStatus(id, status, at) {
      await sql.query(
        `update purchase_quotes set status = $2 where id = $1`,
        [id, status],
      );
    },

    async countSettledForOwnerSince(owner, since) {
      const { rows } = await sql.query<{ count: string }>(
        `select count(*)::text as count from purchase_quotes
         where lower(owner_address) = lower($1)
           and status in ('settled', 'settling')
           and coalesce(settled_at, created_at) >= $2`,
        [owner, since],
      );
      return Number(rows[0]?.count ?? 0);
    },

    async purchaseTotals() {
      const { rows } = await sql.query<{ count: string; total_usd: string; last_settled: string | null }>(
        `select count(*)::text as count,
                coalesce(sum(price_usd), 0)::text as total_usd,
                max(settled_at)::text as last_settled
           from purchase_quotes
          where status = 'settled'`,
      );
      const row = rows[0];
      return {
        count: Number(row?.count ?? 0),
        totalUsd: Math.round(Number(row?.total_usd ?? 0) * 100) / 100,
        lastSettledAt: row?.last_settled ? new Date(row.last_settled) : null,
      };
    },
  };

  const certificationIntents: CertificationIntentsRepo = {
    async insert({ contact, note, createdAt }) {
      const normalized = contact.trim().toLowerCase();
      const id = crypto.randomUUID();
      // Idempotent per contact: a repeat sign-up keeps its original date.
      const { rows } = await sql.query<{ id: string; contact: string; note: string | null; created_at: Date | string }>(
        `insert into certification_intents (id, contact, note, created_at)
         values ($1, $2, $3, $4)
         on conflict (lower(contact)) do nothing
         returning id, contact, note, created_at`,
        [id, contact.trim(), note?.trim() || null, createdAt ?? new Date()],
      );
      if (rows[0]) {
        const row = rows[0];
        const record: CertificationIntent = {
          id: row.id,
          contact: row.contact,
          note: row.note,
          createdAt: new Date(row.created_at),
        };
        return record;
      }
      const existing = await sql.query<{ id: string; contact: string; note: string | null; created_at: Date | string }>(
        'select id, contact, note, created_at from certification_intents where lower(contact) = $1',
        [normalized],
      );
      const row = existing.rows[0];
      return {
        id: row.id,
        contact: row.contact,
        note: row.note,
        createdAt: new Date(row.created_at),
      };
    },

    async countAll() {
      const { rows } = await sql.query<{ count: string }>('select count(*)::text as count from certification_intents');
      return Number(rows[0]?.count ?? 0);
    },

    async countSince(since) {
      const { rows } = await sql.query<{ count: string }>(
        'select count(*)::text as count from certification_intents where created_at >= $1',
        [since],
      );
      return Number(rows[0]?.count ?? 0);
    },
  };

  const packageQuotes: PackageQuotesRepo = {
    async insertQuote(input) {
      await packageQuotes.expireStale(new Date());
      try {
        const { rows } = await sql.query<{
          id: string;
          label: string;
          owner_address: string;
          circuits: PackageQuoteCircuit[];
          name_price_usd: string;
          circuits_price_usd: string;
          total_usd: string;
          currency: string;
          chain_id: number;
          status: string;
          tx_hash: string | null;
          node: string | null;
          circuit_ids: string[];
          expires_at: Date | string;
          created_at: Date | string;
        }>(
          `insert into package_quotes
             (id, label, owner_address, circuits, name_price_usd,
              circuits_price_usd, total_usd, currency, chain_id, status,
              expires_at, created_at)
           values ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,'open',$10,coalesce($11,now()))
           returning *`,
          [
            input.id,
            input.label,
            input.owner,
            JSON.stringify(input.circuits),
            input.namePriceUsd,
            input.circuitsPriceUsd,
            input.totalUsd,
            input.currency,
            input.chainId,
            input.expiresAt,
            input.createdAt ?? null,
          ],
        );
        const row = rows[0];
        return row
          ? {
              id: row.id,
              label: row.label,
              owner: row.owner_address as Address,
              circuits: row.circuits,
              namePriceUsd: Number(row.name_price_usd),
              circuitsPriceUsd: Number(row.circuits_price_usd),
              totalUsd: Number(row.total_usd),
              currency: row.currency,
              chainId: Number(row.chain_id),
              status: row.status as PackageQuote['status'],
              txHash: (row.tx_hash as Hex | null) ?? null,
              node: (row.node as Hex | null) ?? null,
              circuitIds: row.circuit_ids ?? [],
              expiresAt: new Date(row.expires_at),
              createdAt: new Date(row.created_at),
            }
          : null;
      } catch (error) {
        if (isUniqueViolation(error)) return null;
        throw error;
      }
    },
    async findQuote(id) {
      const { rows } = await sql.query<{
        id: string;
        label: string;
        owner_address: string;
        circuits: PackageQuoteCircuit[];
        name_price_usd: string;
        circuits_price_usd: string;
        total_usd: string;
        currency: string;
        chain_id: number;
        status: string;
        tx_hash: string | null;
        node: string | null;
        circuit_ids: string[];
        expires_at: Date | string;
        created_at: Date | string;
      }>('select * from package_quotes where id = $1 limit 1', [id]);
      const row = rows[0];
      return row
        ? {
            id: row.id,
            label: row.label,
            owner: row.owner_address as Address,
            circuits: row.circuits,
            namePriceUsd: Number(row.name_price_usd),
            circuitsPriceUsd: Number(row.circuits_price_usd),
            totalUsd: Number(row.total_usd),
            currency: row.currency,
            chainId: Number(row.chain_id),
            status: row.status as PackageQuote['status'],
            txHash: (row.tx_hash as Hex | null) ?? null,
            node: (row.node as Hex | null) ?? null,
            circuitIds: row.circuit_ids ?? [],
            expiresAt: new Date(row.expires_at),
            createdAt: new Date(row.created_at),
          }
        : null;
    },
    async findActiveByLabel(label, at) {
      const { rows } = await sql.query<{ id: string }>(
        `select id from package_quotes
          where lower(label) = lower($1) and status = 'open' and expires_at > $2
          order by created_at desc limit 1`,
        [label, at],
      );
      return rows[0] ? packageQuotes.findQuote(rows[0].id) : null;
    },
    async cancelQuote(id, owner, at) {
      const { rows } = await sql.query<{ id: string }>(
        `update package_quotes set status = 'cancelled'
          where id = $1 and lower(owner_address) = lower($2)
            and status = 'open' and expires_at > $3
          returning id`,
        [id, owner, at],
      );
      return rows[0] ? packageQuotes.findQuote(id) : null;
    },
    async markSettled(id, receipt) {
      await sql.query(
        `update package_quotes
            set status = 'settled', tx_hash = $2, node = $3, circuit_ids = $4::jsonb
          where id = $1`,
        [id, receipt.txHash, receipt.node, JSON.stringify(receipt.circuitIds)],
      );
    },
    async expireStale(at) {
      const { rows } = await sql.query<{ n: string }>(
        `with changed as (
           update package_quotes set status = 'expired'
            where status = 'open' and expires_at <= $1
            returning 1
         )
         select count(*)::text as n from changed`,
        [at],
      );
      return Number(rows[0]?.n ?? 0);
    },
  };

  interface PaymentBindingRow {
    id: string;
    normalized: string;
    label: string;
    payment_address: string;
    owner_address: string;
    tx_hash: string | null;
    bound_at: Date | string;
    unbound_at: Date | string | null;
    active: boolean;
  }

  const toPaymentBinding = (row: PaymentBindingRow): PaymentBinding => ({
    id: Number(row.id),
    normalized: row.normalized,
    label: row.label,
    paymentAddress: row.payment_address.toLowerCase() as Address,
    ownerAddress: row.owner_address.toLowerCase() as Address,
    txHash: (row.tx_hash as Hex | null) ?? null,
    boundAt: new Date(row.bound_at),
    unboundAt: row.unbound_at ? new Date(row.unbound_at) : null,
    active: row.active,
  });

  const paymentBindings: PaymentBindingsRepo = {
    async upsert(input) {
      // One statement so the previous binding is retired and the new one
      // inserted atomically (a pool gives no such guarantee across queries).
      const { rows } = await sql.query<PaymentBindingRow>(
        `with retired as (
           update payment_bindings
              set active = false, unbound_at = coalesce($6, now())
            where normalized = $1 and active
           returning id
         )
         insert into payment_bindings
           (normalized, label, payment_address, owner_address, tx_hash, bound_at, active)
         values ($1,$2,lower($3),lower($4),$5, coalesce($6, now()), true)
         returning *`,
        [
          input.normalized,
          input.label,
          input.paymentAddress,
          input.ownerAddress,
          input.txHash,
          input.boundAt ?? null,
        ],
      );
      return toPaymentBinding(rows[0]);
    },

    async findActiveByNormalized(normalized) {
      const { rows } = await sql.query<PaymentBindingRow>(
        'select * from payment_bindings where normalized = $1 and active limit 1',
        [normalized],
      );
      return rows[0] ? toPaymentBinding(rows[0]) : null;
    },

    async findLatestByNormalized(normalized) {
      const { rows } = await sql.query<PaymentBindingRow>(
        'select * from payment_bindings where normalized = $1 order by id desc limit 1',
        [normalized],
      );
      return rows[0] ? toPaymentBinding(rows[0]) : null;
    },

    async listActive() {
      const { rows } = await sql.query<PaymentBindingRow>(
        'select * from payment_bindings where active order by id',
      );
      return rows.map(toPaymentBinding);
    },

    async markUnbound(normalized, txHash, at) {
      await sql.query(
        `update payment_bindings
            set active = false, unbound_at = $2,
                tx_hash = coalesce($3, tx_hash)
          where normalized = $1 and active`,
        [normalized, at, txHash],
      );
    },
  };

  const paymentScans: PaymentScansRepo = {
    async ensure(bindingId, chainId, fromBlock) {
      const { rows } = await sql.query<{
        binding_id: string;
        chain_id: number;
        from_block: string;
        last_scanned_block: string;
        scan_status: string;
        last_error: string | null;
        scanned_at: Date | string | null;
      }>(
        `insert into payment_scans (binding_id, chain_id, from_block, last_scanned_block, scan_status)
         values ($1,$2,$3,$3,'pending')
         on conflict (binding_id, chain_id) do nothing
         returning *`,
        [bindingId, chainId, fromBlock],
      );
      if (rows[0]) return toPaymentScan(rows[0]);
      const existing = await paymentScans.get(bindingId, chainId);
      if (!existing) throw new Error(`payment_scans ensure failed for ${bindingId}/${chainId}`);
      return existing;
    },

    async get(bindingId, chainId) {
      const { rows } = await sql.query<{
        binding_id: string;
        chain_id: number;
        from_block: string;
        last_scanned_block: string;
        scan_status: string;
        last_error: string | null;
        scanned_at: Date | string | null;
      }>(
        'select * from payment_scans where binding_id = $1 and chain_id = $2 limit 1',
        [bindingId, chainId],
      );
      return rows[0] ? toPaymentScan(rows[0]) : null;
    },

    async saveCursor(bindingId, chainId, lastScannedBlock, status, error = null) {
      await sql.query(
        `update payment_scans
            set last_scanned_block = $3, scan_status = $4, last_error = $5,
                scanned_at = now()
          where binding_id = $1 and chain_id = $2`,
        [bindingId, chainId, lastScannedBlock, status, error],
      );
    },
  };

  const paymentTransfers: PaymentTransfersRepo = {
    async insertMany(bindingId, transfers) {
      if (transfers.length === 0) return 0;
      // One multi-row insert; on conflict do nothing makes rescans free.
      const values: unknown[] = [];
      const tuples = transfers.map((transfer, index) => {
        const base = index * 10;
        values.push(
          bindingId,
          transfer.chainId,
          transfer.txHash,
          transfer.logIndex,
          transfer.from.toLowerCase(),
          transfer.to.toLowerCase(),
          transfer.token.toLowerCase(),
          transfer.valueBaseUnits,
          transfer.blockNumber,
          new Date(transfer.timestamp * 1000),
        );
        return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9},$${base + 10})`;
      });
      const { rows } = await sql.query<{ one: number }>(
        `insert into payment_transfers
           (binding_id, chain_id, tx_hash, log_index, from_addr, to_addr, token,
            value_base_units, block_number, block_ts)
         values ${tuples.join(',')}
         on conflict (chain_id, tx_hash, log_index) do nothing
         returning 1 as one`,
        values,
      );
      return rows.length;
    },

    async listByBinding(bindingId) {
      const { rows } = await sql.query<{
        chain_id: number;
        tx_hash: string;
        log_index: number;
        from_addr: string;
        to_addr: string;
        token: string;
        value_base_units: string;
        block_number: string;
        block_ts: Date | string;
      }>(
        'select * from payment_transfers where binding_id = $1 order by block_number, log_index',
        [bindingId],
      );
      return rows.map((row) => ({
        chainId: Number(row.chain_id),
        txHash: row.tx_hash as Hex,
        logIndex: Number(row.log_index),
        from: row.from_addr as Address,
        to: row.to_addr as Address,
        token: row.token as Address,
        valueBaseUnits: row.value_base_units,
        blockNumber: Number(row.block_number),
        timestamp: Math.floor(new Date(row.block_ts).getTime() / 1000),
      }));
    },

    async deleteByBinding(bindingId) {
      await sql.query('delete from payment_transfers where binding_id = $1', [bindingId]);
    },
  };

  return { names, sponsorship, requests, cards, invitationClaims, xActivations, certificateBonuses, purchases, packageQuotes, certificationIntents, paymentBindings, paymentScans, paymentTransfers };
}

function toPaymentScan(row: {
  binding_id: string;
  chain_id: number;
  from_block: string;
  last_scanned_block: string;
  scan_status: string;
  last_error: string | null;
  scanned_at: Date | string | null;
}): PaymentScan {
  return {
    bindingId: Number(row.binding_id),
    chainId: Number(row.chain_id),
    fromBlock: Number(row.from_block),
    lastScannedBlock: Number(row.last_scanned_block),
    scanStatus: row.scan_status as PaymentScan['scanStatus'],
    lastError: row.last_error,
    scannedAt: row.scanned_at ? new Date(row.scanned_at) : null,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505';
}
