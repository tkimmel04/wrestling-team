begin;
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
commit;
