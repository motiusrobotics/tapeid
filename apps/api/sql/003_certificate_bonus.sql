-- Rule-certificate bonus: one free four-character name per taped-out
-- spending-rule circuit. Keyed by the circuit, so a certificate can never be
-- spent twice, whoever holds it later.
create table if not exists certificate_bonuses (
  processor       text        not null,
  circuit_id      text        not null,
  wallet_address  text        not null,
  claimed_label   text        not null,
  tx_hash         text,
  claimed_at      timestamptz not null default now(),
  primary key (processor, circuit_id)
);
