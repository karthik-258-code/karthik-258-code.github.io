-- The last numbers read from each profile. Only the "stats" function (service role) reads and writes them; visitors get them through that function.
create table public.numbers (
  k text primary key check (k in ('lc', 'cc', 'gh', 'hub')),
  v jsonb,
  tried timestamptz not null default now(),
  read timestamptz
);
alter table public.numbers enable row level security;
revoke all on public.numbers from anon, authenticated;
grant select, insert, update on public.numbers to service_role;
