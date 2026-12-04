create table if not exists orders (
  id uuid primary key,
  site_id uuid not null references sites on delete cascade,
  decision_id uuid not null,
  owner_account text not null,
  agent_token text not null,
  agent_name text,
  items jsonb not null,
  total_eur numeric(12,2) not null,
  created_at timestamptz not null default now()
);
