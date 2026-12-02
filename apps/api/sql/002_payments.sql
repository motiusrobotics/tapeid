-- Payment stamps (roadmap phase 1, "付款即章"). Three tables, all idempotent
-- (create if not exists / on conflict do nothing) like 001_init.sql.
--
-- Raw transfers are stored, not aggregates: if the published rules change, the
-- passports can be recomputed offline from payment_transfers.

-- One row per bind of a payment address to a name. Rebinding creates a new row
-- and deactivates the old one; only transfers after `bound_at` of the ACTIVE
-- row count, and a rebind discards the previous binding's transfers.
create table if not exists payment_bindings (
  id                bigserial primary key,
  normalized        text        not null,
  label             text        not null,
  payment_address   text        not null,
  owner_address     text        not null,
  tx_hash           text,
  bound_at          timestamptz not null default now(),
  unbound_at        timestamptz,
  active            boolean     not null default true
);

create index if not exists payment_bindings_normalized_idx on payment_bindings (normalized, active);
create index if not exists payment_bindings_owner_idx on payment_bindings (owner_address);
create index if not exists payment_bindings_address_idx on payment_bindings (payment_address);

-- Scan cursor per binding per chain. from_block is pinned at bind time: the
-- indexer only scans forward, never history before the bind.
create table if not exists payment_scans (
  binding_id          bigint      not null references payment_bindings (id) on delete cascade,
  chain_id            integer     not null,
  from_block          bigint      not null,
  last_scanned_block  bigint      not null,
  scan_status         text        not null check (scan_status in ('pending', 'ok', 'error')),
  last_error          text,
  scanned_at          timestamptz,
  unique (binding_id, chain_id)
);

-- Raw Transfer events sent by the bound address. value_base_units is numeric:
-- bigint would overflow on sum() and the value can exceed 2^53 base units.
create table if not exists payment_transfers (
  id                bigserial primary key,
  binding_id        bigint        not null references payment_bindings (id) on delete cascade,
  chain_id          integer       not null,
  tx_hash           text          not null,
  log_index         integer       not null,
  from_addr         text          not null,
  to_addr           text          not null,
  token             text          not null,
  value_base_units  numeric(78,0) not null,
  block_number      bigint        not null,
  block_ts          timestamptz   not null,
  unique (chain_id, tx_hash, log_index)
);

create index if not exists payment_transfers_binding_idx on payment_transfers (binding_id, block_number);
