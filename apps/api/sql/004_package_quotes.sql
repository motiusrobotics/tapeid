-- Short reservations for a complete TapeID identity package. The quote is
-- off-chain, but the registrar is relayer-gated, so it is authoritative for
-- names issued through this service. One label may have only one live quote.
create table if not exists package_quotes (
  id                  uuid primary key,
  label               text          not null,
  owner_address       text          not null,
  circuits            jsonb         not null,
  name_price_usd      numeric(20,9) not null,
  circuits_price_usd  numeric(20,9) not null,
  total_usd           numeric(20,9) not null,
  currency            text          not null,
  chain_id            integer       not null,
  status              text          not null check (status in ('open', 'settled', 'cancelled', 'expired')),
  tx_hash             text,
  node                text,
  circuit_ids         jsonb         not null default '[]'::jsonb,
  expires_at          timestamptz   not null,
  created_at          timestamptz   not null default now()
);

create unique index if not exists package_quotes_one_open_label_idx
  on package_quotes (lower(label))
  where status = 'open';

create index if not exists package_quotes_owner_idx
  on package_quotes (lower(owner_address), created_at desc);
