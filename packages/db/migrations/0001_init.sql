-- Countersign schema (PRD §14), Postgres 16. All times UTC.
create extension if not exists citext;

create table if not exists users (
  id uuid primary key,
  username citext unique not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  id text primary key,                 -- sha256(token) hex
  user_id uuid not null references users on delete cascade,
  csrf text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table if not exists login_attempts (
  key text not null,
  at timestamptz not null default now()
);
create index if not exists login_attempts_key on login_attempts (key, at);

create table if not exists sites (
  id uuid primary key,
  slug citext unique not null,
  name text not null,
  hostname text not null,
  pay_to_account text,
  default_asset text not null default 'CCD',
  unsigned_default text not null default 'browse_only' check (unsigned_default in ('browse_only','block')),
  max_validity_s int not null default 300 check (max_validity_s between 30 and 86400),
  skew_s int not null default 5,
  cache_ttl_s int not null default 60 check (cache_ttl_s between 10 and 600),
  registry_failure_mode text not null default 'fail_closed' check (registry_failure_mode in ('fail_closed','allow_cached')),
  facilitator_url text,
  anchor_account text,
  ip_salt bytea not null,
  retention_days int not null default 30,
  is_demo boolean not null default false,
  chain_seq bigint not null default 0,
  chain_head text not null default '0000000000000000000000000000000000000000000000000000000000000000',
  created_at timestamptz not null default now()
);

create table if not exists site_members (
  site_id uuid references sites on delete cascade,
  user_id uuid references users on delete cascade,
  role text not null check (role in ('owner','viewer')),
  primary key (site_id, user_id)
);

create table if not exists site_api_keys (
  id uuid primary key,
  site_id uuid not null references sites on delete cascade,
  prefix text not null,
  key_hash text not null,
  name text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists site_api_keys_prefix on site_api_keys (prefix);

create table if not exists rules (
  id uuid primary key,
  site_id uuid not null references sites on delete cascade,
  position int not null,
  name text not null,
  match jsonb not null,
  action jsonb not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (site_id, position) deferrable initially deferred
);

create table if not exists bans (
  id uuid primary key,
  site_id uuid not null references sites on delete cascade,
  owner_account text not null,
  reason text not null,
  created_by text,
  created_at timestamptz not null default now(),
  lifted_at timestamptz,
  lifted_by text
);
create unique index if not exists bans_active on bans (site_id, owner_account) where lifted_at is null;

create table if not exists nonces (
  site_id uuid not null,
  keyid text not null,
  nonce text not null,
  expires_at timestamptz not null,
  primary key (site_id, keyid, nonce)
);
create index if not exists nonces_exp on nonces (expires_at);

create table if not exists decisions (
  id uuid primary key,
  site_id uuid not null references sites on delete cascade,
  seq bigint not null,
  received_at timestamptz not null,
  method text not null,
  host text not null,
  path text not null,
  outcome text not null,
  reason text not null,
  action text not null,
  http_status int not null,
  rule_name text,
  keyid text,
  owner_account text,
  agent_token text,
  agent_name text,
  payment_id uuid,
  total_ms int not null,
  tags text[] not null default '{}',
  entry jsonb not null,                 -- the full Decision object hashed into the chain
  prev_hash text not null,
  record_hash text not null unique,
  unique (site_id, seq)
);
create index if not exists decisions_site_time on decisions (site_id, received_at desc);
create index if not exists decisions_owner on decisions (site_id, owner_account, received_at desc);

create table if not exists payments (
  id uuid primary key,
  site_id uuid not null references sites on delete cascade,
  decision_id uuid,
  payload_sha256 text unique,           -- idempotency: one settlement per signed transaction
  scheme text not null,
  network text not null,
  asset text not null,
  amount_atomic numeric(78,0) not null,
  pay_to text not null,
  payer text,
  agent_token text,
  owner_account text,
  wallet_match boolean,
  tx_hash text,
  refund_tx_hash text,
  status text not null check (status in ('required','pending','settled','failed','refunded')),
  error text,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index if not exists payments_site_time on payments (site_id, created_at desc);

create table if not exists owner_attestations (
  site_id uuid not null references sites on delete cascade,
  owner_account text not null,
  attribute text not null,
  value boolean not null,
  proof_sha256 text not null,
  verified_at timestamptz not null,
  expires_at timestamptz not null,
  primary key (site_id, owner_account, attribute)
);

create table if not exists proof_challenges (
  id text primary key,
  site_id uuid not null references sites on delete cascade,
  owner_account text not null,
  attribute text not null,
  challenge text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);

create table if not exists anchors (
  id uuid primary key,
  site_id uuid not null references sites on delete cascade,
  from_seq bigint not null,
  to_seq bigint not null,
  chain_head text not null,
  payload text not null,
  tx_hash text,
  status text not null check (status in ('pending','anchored','failed')),
  error text,
  created_at timestamptz not null default now(),
  anchored_at timestamptz
);

create table if not exists incidents (
  id uuid primary key,
  site_id uuid not null references sites on delete cascade,
  owner_account text not null,
  created_by text,
  from_time timestamptz,
  to_time timestamptz,
  file_sha256 text not null,
  file_json jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists rate_buckets (
  site_id uuid not null,
  owner_account text not null,
  rule_id uuid not null,
  tokens double precision not null,
  updated_at timestamptz not null,
  primary key (site_id, owner_account, rule_id)
);

create table if not exists owner_agents (
  id uuid primary key,
  user_id uuid references users,
  owner_account text not null,
  agent_token text unique,
  name text,
  signature_agent text not null,
  keyid text not null,
  card_url text,
  setup_state jsonb not null default '{}'
);

create table if not exists agent_events (
  id uuid primary key,
  agent_token text,
  agent_name text,
  site_host text not null,
  kind text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists agent_events_agent on agent_events (agent_name, created_at desc);

create table if not exists demo_runs (
  id uuid primary key,
  scenario text not null,
  ip_hash text,
  status text not null,
  detail jsonb not null default '{}',
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists facilitator_settlements (
  payload_sha256 text primary key,
  payer text not null,
  network text not null,
  asset text not null,
  amount_atomic numeric(78,0) not null,
  pay_to text not null,
  tx_hash text,
  status text not null check (status in ('submitting','settled','failed')),
  error text,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index if not exists facilitator_settlements_payer on facilitator_settlements (payer, created_at desc);

create table if not exists schema_migrations (version text primary key, applied_at timestamptz not null default now());
