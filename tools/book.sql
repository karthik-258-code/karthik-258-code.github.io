-- The visitor book. Visitors may read the cards that are not hidden, and add one through add_card(). Nothing else.
-- To take a card out of the book: Supabase > Table Editor > cards > set "hidden" to true, or delete the row.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.cards (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 22),
  say text not null check (char_length(say) between 1 and 140),
  pic smallint not null check (pic between 0 and 99),
  col smallint not null check (col between 0 and 2),
  made timestamptz not null default now(),
  hidden boolean not null default false
);
alter table public.cards enable row level security;
revoke all on public.cards from anon, authenticated;
grant select (id, name, say, pic, col, made) on public.cards to anon, authenticated;
create policy "anyone reads the cards that are not hidden" on public.cards
  for select to anon, authenticated using (not hidden);

-- Who added a card in the last day, as a scrambled code and never the address itself. Only used to stop floods.
create table private.secret (salt text not null);
insert into private.secret values (gen_random_uuid()::text || gen_random_uuid()::text);
create table private.recent (who text not null, card bigint not null references public.cards on delete cascade, at timestamptz not null default now());
create index recent_at on private.recent (at);
create index recent_card on private.recent (card);
alter table private.secret enable row level security;
alter table private.recent enable row level security;

create function public.add_card(name text, say text, pic int, col int)
returns table (id bigint, made timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  h json := nullif(current_setting('request.headers', true), '')::json;
  n text := btrim(regexp_replace(coalesce($1, ''), '[[:cntrl:][:space:]]+', ' ', 'g'));
  s text := btrim(regexp_replace(coalesce($2, ''), '[[:cntrl:][:space:]]+', ' ', 'g'));
  me text;
  new_id bigint;
  new_made timestamptz;
begin
  if char_length(n) not between 1 and 22 or char_length(s) not between 1 and 140
     or $3 is null or $3 not between 0 and 99 or $4 is null or $4 not between 0 and 2 then
    raise sqlstate 'PT400' using message = 'shape';
  end if;
  if (n || ' ' || s) ~* '(https?:|www\.|\.(com|net|org|ru|xyz|io|link|shop)\M)' then
    raise sqlstate 'PT400' using message = 'link';
  end if;
  select encode(sha256(convert_to(x.salt || coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1), ''), 'UTF8')), 'hex')
    into me from private.secret x;
  -- one at a time, so the counts below are true
  perform pg_advisory_xact_lock(7042);
  delete from private.recent r where r.at < now() - interval '1 day';
  -- the same card again is a retry after a lost answer: give back the first one
  return query select c.id, c.made from public.cards c join private.recent r on r.card = c.id
    where r.who = me and c.name = n and c.say = s limit 1;
  if found then return; end if;
  if (select count(*) from private.recent r where r.who = me and r.at > now() - interval '1 hour') >= 5
     or (select count(*) from private.recent r where r.at > now() - interval '1 hour') >= 60 then
    raise sqlstate 'PT429' using message = 'many';
  end if;
  insert into public.cards as c (name, say, pic, col) values (n, s, $3, $4)
    returning c.id, c.made into new_id, new_made;
  insert into private.recent (who, card) values (me, new_id);
  return query select new_id, new_made;
end $$;
revoke all on function public.add_card(text, text, int, int) from public;
grant execute on function public.add_card(text, text, int, int) to anon, authenticated;
