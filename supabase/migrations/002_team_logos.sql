begin;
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
commit;
