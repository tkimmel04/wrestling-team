-- Run once in the Supabase SQL Editor for a fresh project.
-- The mobile app uses only the publishable key; these rules enforce team access.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 100),
  invite_code text not null unique,
  owner_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'wrestler' check (role in ('admin', 'wrestler', 'member')),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create index team_members_user_id_idx on public.team_members(user_id);

alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;

create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), 'Member'), 80)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users for each row execute function public.handle_new_user();

create function public.is_team_member(p_team_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.team_members
    where team_id = p_team_id and user_id = (select auth.uid())
  );
$$;

create policy "Read own profile" on public.profiles
for select to authenticated using (id = (select auth.uid()));

create policy "Read joined teams" on public.teams
for select to authenticated using (public.is_team_member(id));

create policy "Read fellow members" on public.team_members
for select to authenticated using (public.is_team_member(team_id));

-- Direct writes to teams and memberships are denied by RLS. Only these
-- functions can create a team or accept an invite code.
create function public.create_team(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_team_id uuid;
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'Sign in to create a team';
  end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 100 then
    raise exception 'Team name must be 2 to 100 characters';
  end if;

  insert into public.teams (name, invite_code, owner_id)
  values (trim(p_name), upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)), v_user_id)
  returning id into v_team_id;

  insert into public.team_members (team_id, user_id, role)
  values (v_team_id, v_user_id, 'admin');
  return v_team_id;
end;
$$;

create function public.join_team(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_team_id uuid;
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'Sign in to join a team';
  end if;

  select id into v_team_id from public.teams
  where invite_code = upper(trim(coalesce(p_code, '')));
  if v_team_id is null then
    raise exception 'Invite code not found';
  end if;

  insert into public.team_members (team_id, user_id)
  values (v_team_id, v_user_id)
  on conflict do nothing;
  return v_team_id;
end;
$$;

revoke all on function public.create_team(text) from public, anon;
revoke all on function public.join_team(text) from public, anon;
grant execute on function public.create_team(text) to authenticated;
grant execute on function public.join_team(text) to authenticated;

grant select on public.profiles, public.team_members to authenticated;

-- Only my_teams exposes invite codes, scoped to the owning admin.
revoke select on public.teams from public, anon, authenticated;
revoke select (invite_code) on public.teams from public, anon, authenticated;
grant select (id, name, owner_id, created_at) on public.teams to authenticated;

create function public.my_teams()
returns table (id uuid, name text, role text, invite_code text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, m.role,
    case when m.role = 'admin' and t.owner_id = m.user_id then t.invite_code end
  from public.team_members m
  join public.teams t on t.id = m.team_id
  where m.user_id = (select auth.uid())
  order by t.created_at, t.id;
$$;

revoke all on function public.my_teams() from public, anon;
grant execute on function public.my_teams() to authenticated;

-- Small, private thumbnails only. No original camera files.
create table public.team_logos (
  team_id uuid primary key references public.teams(id) on delete cascade,
  png text not null check (
    length(png) between 32 and 262144 and left(png, 11) = 'iVBORw0KGgo'
    and png ~ '^[A-Za-z0-9+/]+={0,2}$'
  )
);
alter table public.team_logos enable row level security;
revoke all on public.team_logos from public, anon, authenticated;
grant select, insert, update on public.team_logos to authenticated;

create policy "Members see team logos" on public.team_logos
for select to authenticated using (public.is_team_member(team_id));

-- The owner is the only coach/admin in the current team model.
create policy "Owner adds logo" on public.team_logos
for insert to authenticated with check (exists (
  select 1 from public.teams t where t.id = team_logos.team_id and t.owner_id = (select auth.uid())
));

create policy "Owner replaces logo" on public.team_logos
for update to authenticated using (exists (
  select 1 from public.teams t where t.id = team_logos.team_id and t.owner_id = (select auth.uid())
));

create table public.team_events (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  kind text not null check (kind in ('practice','individual','team','weigh_in')),
  title text not null check (length(trim(title)) between 1 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  location text not null default '' check (length(location) <= 240),
  comments text not null default '' check (length(comments) <= 2000),
  parent_id uuid,
  -- Composite key prevents linking to another team or to another weigh-in.
  can_host boolean generated always as (kind <> 'weigh_in') stored,
  required_host boolean generated always as (true) stored,
  unique (team_id, id, can_host),
  check (parent_id is null or kind = 'weigh_in'),
  foreign key (team_id, parent_id, required_host)
    references public.team_events(team_id, id, can_host)
);

create index team_events_calendar on public.team_events(team_id, starts_at);
alter table public.team_events enable row level security;
revoke all on public.team_events from public, anon, authenticated;
grant select, insert on public.team_events to authenticated;

create policy "Team reads schedule" on public.team_events
for select to authenticated using (public.is_team_member(team_id));

create policy "Team owner schedules events" on public.team_events
for insert to authenticated with check (
  public.is_team_member(team_id) and exists (
    select 1 from public.teams t
    where t.id = team_events.team_id and t.owner_id = (select auth.uid())
  )
);
