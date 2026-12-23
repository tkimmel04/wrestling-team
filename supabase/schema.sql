-- Run once in the Supabase SQL Editor for a fresh project.
-- The mobile app uses only the publishable key; these rules enforce team access.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 80),
  role text not null check (role in ('coach', 'wrestler', 'parent')),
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
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), 'Member'), 80),
    case when new.raw_user_meta_data ->> 'role' in ('coach', 'wrestler', 'parent')
      then new.raw_user_meta_data ->> 'role' else 'wrestler' end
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
  if v_user_id is null or not exists (
    select 1 from public.profiles where id = v_user_id and role = 'coach'
  ) then
    raise exception 'Only a coach can create a team';
  end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 100 then
    raise exception 'Team name must be 2 to 100 characters';
  end if;

  insert into public.teams (name, invite_code, owner_id)
  values (trim(p_name), upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)), v_user_id)
  returning id into v_team_id;

  insert into public.team_members (team_id, user_id)
  values (v_team_id, v_user_id);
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

grant select on public.profiles, public.teams, public.team_members to authenticated;
