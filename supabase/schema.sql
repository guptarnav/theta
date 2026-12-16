-- theta leaderboard schema. Run once in the Supabase SQL editor.
-- Only daily totals are shared. Notes, problem lists, and raw logs never leave the device
-- except through the owner's private GitHub sync.

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default 'Anonymous' check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  created_by uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.daily_stats (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  minutes integer not null default 0 check (minutes between 0 and 1440),
  problems integer not null default 0 check (problems between 0 and 1000),
  zetamac_best integer not null default 0 check (zetamac_best between 0 and 1000),
  streak integer not null default 0 check (streak between 0 and 10000),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.daily_stats enable row level security;

-- membership helper, security definer so policies on group_members do not recurse
create or replace function public.shares_group(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from group_members m1 join group_members m2 on m1.group_id = m2.group_id
    where m1.user_id = a and m2.user_id = b
  )
$$;

create or replace function public.is_member(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = g and user_id = auth.uid())
$$;

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select
  using (id = auth.uid() or public.shares_group(auth.uid(), id));
drop policy if exists "profiles write" on public.profiles;
create policy "profiles write" on public.profiles for all
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "groups read" on public.groups;
create policy "groups read" on public.groups for select using (public.is_member(id));
drop policy if exists "groups create" on public.groups;
create policy "groups create" on public.groups for insert with check (created_by = auth.uid());

drop policy if exists "members read" on public.group_members;
create policy "members read" on public.group_members for select using (public.is_member(group_id));
drop policy if exists "members leave" on public.group_members;
create policy "members leave" on public.group_members for delete using (user_id = auth.uid());

drop policy if exists "stats read" on public.daily_stats;
create policy "stats read" on public.daily_stats for select
  using (user_id = auth.uid() or public.shares_group(auth.uid(), user_id));
drop policy if exists "stats write" on public.daily_stats;
create policy "stats write" on public.daily_stats for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- create a group and join it in one call
create or replace function public.create_group(group_name text) returns public.groups
language plpgsql security definer set search_path = public as $$
declare g public.groups;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into groups (name, created_by) values (group_name, auth.uid()) returning * into g;
  insert into group_members (group_id, user_id) values (g.id, auth.uid());
  return g;
end $$;

-- join by invite code
create or replace function public.join_group(invite text) returns public.groups
language plpgsql security definer set search_path = public as $$
declare g public.groups;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into g from groups where code = upper(trim(invite));
  if g.id is null then raise exception 'no group with that code'; end if;
  insert into group_members (group_id, user_id) values (g.id, auth.uid()) on conflict do nothing;
  return g;
end $$;

-- totals per member over a date range
create or replace function public.leaderboard(g uuid, from_day date, to_day date)
returns table (user_id uuid, name text, minutes bigint, problems bigint, zetamac_best integer, streak integer, active_days bigint)
language sql stable security definer set search_path = public as $$
  select m.user_id, coalesce(p.name, 'Anonymous'),
    coalesce(sum(s.minutes), 0), coalesce(sum(s.problems), 0), coalesce(max(s.zetamac_best), 0),
    coalesce((select s2.streak from daily_stats s2 where s2.user_id = m.user_id order by s2.day desc limit 1), 0),
    count(s.day) filter (where s.minutes > 0)
  from group_members m
  left join profiles p on p.id = m.user_id
  left join daily_stats s on s.user_id = m.user_id and s.day between from_day and to_day
  where m.group_id = g and public.is_member(g)
  group by m.user_id, p.name
$$;

grant execute on function public.create_group(text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.leaderboard(uuid, date, date) to authenticated;

-- Newer Supabase projects do not grant table privileges to API roles automatically.
-- Signed-in users get exactly what the policies above allow; anonymous visitors get nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.daily_stats to authenticated;
grant select on public.groups to authenticated;
grant select, delete on public.group_members to authenticated;
revoke all on public.profiles, public.groups, public.group_members, public.daily_stats from anon;
