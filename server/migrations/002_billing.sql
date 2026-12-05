-- Billing: plan-set credits or a subscription per firm, and the Stripe events already applied (webhook retries are no-ops)
create table if not exists entitlements (
  org_id text primary key references orgs(id) on delete cascade,
  credits integer not null default 0 check (credits >= 0),
  subscription_id text,
  subscription_status text,
  stripe_customer text,
  updated_at timestamptz not null default now()
);
create table if not exists stripe_events (
  id text primary key,
  type text not null,
  at timestamptz not null default now()
);
