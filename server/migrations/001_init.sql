-- Golden Permit backend schema. Every row that holds customer data carries org_id; every query filters on it.
create table if not exists orgs (
  id text primary key,
  name text not null,
  retention_days integer not null default 365,      -- plan files and reviews older than this are purged
  ai_training_consent boolean not null default false, -- logging AI decisions for evaluation needs explicit consent
  wrapped_key text not null,                          -- the org's data key, encrypted with the master key
  created_at timestamptz not null default now()
);
create table if not exists users (
  id text primary key,
  email text not null unique,
  name text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists members (
  org_id text not null references orgs(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  role text not null check (role in ('owner','admin','member','viewer')),
  primary key (org_id, user_id)
);
create table if not exists identities (            -- OAuth logins (google, microsoft) linked to a user
  provider text not null, subject text not null, user_id text not null references users(id) on delete cascade,
  primary key (provider, subject)
);
create table if not exists sessions (
  id text primary key,                              -- stored as a SHA-256 hash of the cookie value
  user_id text not null references users(id) on delete cascade,
  org_id text not null references orgs(id) on delete cascade,
  expires_at timestamptz not null
);
create table if not exists login_tokens (            -- email magic links
  token_hash text primary key, email text not null, expires_at timestamptz not null, used boolean not null default false
);
create table if not exists docs (                    -- the app's document store: reviews/<id> (team) and data/users/<uid>/... (private)
  org_id text not null references orgs(id) on delete cascade,
  path text not null,
  parent text not null,
  owner_id text,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (org_id, path)
);
create index if not exists docs_parent on docs(org_id, parent);
create table if not exists files (                   -- encrypted plan files; bytes live in object storage
  id text primary key,
  org_id text not null references orgs(id) on delete cascade,
  owner_id text not null,
  size integer not null,
  content_type text not null,
  created_at timestamptz not null default now()
);
create table if not exists usage (                    -- metering: one row per billable event
  id bigserial primary key,
  org_id text not null references orgs(id) on delete cascade,
  kind text not null check (kind in ('plan_set','ai_call')),
  quantity integer not null default 1,
  at timestamptz not null default now()
);
create table if not exists audit (                    -- who did what; never plan contents
  id bigserial primary key,
  org_id text not null,
  user_id text,
  action text not null,
  target text,
  at timestamptz not null default now()
);
create table if not exists ai_decisions (             -- with consent only: AI finding id, accepted/dismissed, for evaluation
  id bigserial primary key,
  org_id text not null references orgs(id) on delete cascade,
  finding text not null,
  decision text not null check (decision in ('accepted','dismissed')),
  at timestamptz not null default now()
);
