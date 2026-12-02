create table if not exists x_activations (
  id              bigserial primary key,
  x_handle        text        not null,
  post_id         text        not null,
  post_url        text        not null,
  wallet_address  text        not null,
  label           text        not null,
  tx_hash         text,
  status          text        not null default 'reserved'
                              check (status in ('reserved', 'complete')),
  created_at      timestamptz not null default now(),
  completed_at    timestamptz
);

create unique index if not exists x_activations_handle_unique
  on x_activations (lower(x_handle));
create unique index if not exists x_activations_post_unique
  on x_activations (post_id);
create unique index if not exists x_activations_wallet_unique
  on x_activations (lower(wallet_address));
