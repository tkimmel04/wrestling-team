-- Upgrade the original schema once. Fresh projects use schema.sql alone.
begin;
alter table public.team_members add column role text not null default 'wrestler' check (role in ('admin', 'wrestler', 'member'));

-- Keep non-owner coaches and parents as ordinary members pending review.
update public.team_members m set role = 'member'
from public.profiles p where p.id = m.user_id and p.role <> 'wrestler';

insert into public.team_members (team_id, user_id, role)
select id, owner_id, 'admin' from public.teams
on conflict (team_id, user_id) do update set role = 'admin';

create or replace function public.handle_new_user()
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

create or replace function public.create_team(p_name text)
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

-- join_team already omits role, so the wrestler default applies.
alter table public.profiles drop column role;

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

commit;
