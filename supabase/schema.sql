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

-- Team rooms use live membership. Private rooms additionally require inclusion.
create table public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  kind text not null check (kind in ('team','direct','group')),
  title text not null check (length(title) between 1 and 80),
  participants uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create unique index team_room on public.chat_rooms(team_id) where kind = 'team';
create unique index direct_pair on public.chat_rooms(team_id, participants) where kind = 'direct';
create index team_chats on public.chat_rooms(team_id);

create function public.add_team_room() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.chat_rooms(team_id,kind,title) values(new.id,'team','Team chat');
  return new;
end;
$$;
create trigger team_chat after insert on public.teams for each row execute function public.add_team_room();
insert into public.chat_rooms(team_id,kind,title) select id,'team','Team chat' from public.teams;

create function public.chat_people(p_team uuid)
returns table (id uuid, display_name text, role text)
language sql stable security definer set search_path = '' as $$
  select p.id,p.display_name,m.role from public.team_members m join public.profiles p on p.id=m.user_id
  where m.team_id=p_team and public.is_team_member(p_team) order by p.display_name,p.id;
$$;

create function public.start_chat(p_team uuid, p_users uuid[], p_title text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  people uuid[];
  room uuid;
begin
  if not public.is_team_member(p_team) then raise exception 'Team membership required'; end if;
  select array_agg(distinct u order by u) into people from unnest(array_append(p_users,auth.uid())) u;
  if cardinality(people)<2 or exists (
    select 1 from unnest(people) u where not exists (
      select 1 from public.team_members m where m.team_id=p_team and m.user_id=u
    )
  ) then raise exception 'Choose current teammates'; end if;
  if p_title is null then
    if cardinality(people)<>2 then raise exception 'Select one person'; end if;
    insert into public.chat_rooms(team_id,kind,title,participants)
      values(p_team,'direct','Direct message',people)
      on conflict (team_id,participants) where kind='direct' do nothing returning id into room;
    if room is null then
      select id into room from public.chat_rooms where team_id=p_team and kind='direct' and participants=people;
    end if;
  else
    insert into public.chat_rooms(team_id,kind,title,participants)
      values(p_team,'group',trim(p_title),people) returning id into room;
  end if;
  return room;
end;
$$;

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms on delete cascade,
  sender_id uuid default auth.uid() references public.profiles on delete set null,
  body text not null default '' check (length(body)<=4000),
  file_path text unique,
  file_name text check (length(file_name) between 1 and 255),
  sent_at timestamptz not null default clock_timestamp(),
  check (length(trim(body))>0 or file_path is not null),
  check ((file_path is null) = (file_name is null))
);
create index chat_history on public.chat_messages(room_id,sent_at desc,id);
alter table public.chat_rooms enable row level security;
alter table public.chat_messages enable row level security;
revoke all on public.chat_rooms,public.chat_messages from public,anon,authenticated;
grant select on public.chat_rooms,public.chat_messages to authenticated;
grant insert(room_id,body,file_path,file_name) on public.chat_messages to authenticated;

create policy "Read participating rooms" on public.chat_rooms for select to authenticated
using (public.is_team_member(team_id) and (kind='team' or (select auth.uid())=any(participants)));

create function public.in_chat(p_room text) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists(select 1 from public.chat_rooms where id::text=p_room);
$$;
create policy "Read participating messages" on public.chat_messages for select to authenticated
using (public.in_chat(room_id::text));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('chat-files','chat-files',false,10485760,
  array['image/jpeg','image/png','image/webp','image/heic','image/heif','image/gif','application/pdf','text/plain','video/mp4','video/quicktime','audio/mpeg','audio/mp4','audio/x-m4a']);

create policy "Upload to participating chats" on storage.objects for insert to authenticated
with check (bucket_id='chat-files' and public.in_chat(split_part(name,'/',1))
  and split_part(name,'/',2)=(select auth.uid())::text);
create policy "Read participating files" on storage.objects for select to authenticated
using (bucket_id='chat-files' and public.in_chat(split_part(name,'/',1)));

create policy "Post to participating chats" on public.chat_messages for insert to authenticated
with check (sender_id=(select auth.uid()) and public.in_chat(room_id::text)
  and (file_path is null or (
    split_part(file_path,'/',1)=room_id::text and split_part(file_path,'/',2)=sender_id::text
    and exists(select 1 from storage.objects o where o.bucket_id='chat-files' and o.name=file_path)
  )));

revoke all on function public.chat_people(uuid),public.start_chat(uuid,uuid[],text),public.in_chat(text) from public,anon;
grant execute on function public.chat_people(uuid),public.start_chat(uuid,uuid[],text),public.in_chat(text) to authenticated;
alter publication supabase_realtime add table public.chat_messages,public.chat_rooms;

-- Per-device opt-in. The auth session join stops delivery after logout.
create extension if not exists pg_net with schema extensions;
create table public.chat_devices (
  token text primary key check (token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$'),
  user_id uuid not null references public.profiles on delete cascade,
  session_id uuid not null unique
);
alter table public.chat_devices enable row level security;
revoke all on public.chat_devices from public,anon,authenticated;
create index chat_device_users on public.chat_devices(user_id);

create function public.chat_alerts() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.chat_devices where user_id=auth.uid()
    and session_id=(auth.jwt()->>'session_id')::uuid);
$$;

create function public.set_chat_alerts(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare sid uuid := (auth.jwt()->>'session_id')::uuid;
begin
  delete from public.chat_devices where session_id=sid and user_id=auth.uid();
  if p_token is not null then
    insert into public.chat_devices(token,user_id,session_id) values(p_token,auth.uid(),sid)
      on conflict(token) do update set user_id=excluded.user_id,session_id=excluded.session_id;
  end if;
end;
$$;
revoke all on function public.chat_alerts(),public.set_chat_alerts(text) from public,anon;
grant execute on function public.chat_alerts(),public.set_chat_alerts(text) to authenticated;

create function public.notify_chat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare batch jsonb;
begin
  for batch in
    select jsonb_agg(jsonb_build_object('to',token,'title','WrestleOff',
      'body','You have a new message.','channelId','messages','sound','default',
      'data',jsonb_build_object('room',new.room_id)))
    from (
      select d.token,(row_number() over(order by d.token)-1)/100 as chunk
      from public.chat_rooms r
      join public.team_members m on m.team_id=r.team_id
      join public.chat_devices d on d.user_id=m.user_id
      join auth.sessions s on s.id=d.session_id and s.user_id=d.user_id
      where r.id=new.room_id and m.user_id<>new.sender_id
        and (r.kind='team' or m.user_id=any(r.participants))
    ) recipients group by chunk
  loop
    perform net.http_post(url:='https://exp.host/--/api/v2/push/send',
      headers:='{"Content-Type":"application/json"}'::jsonb, body:=batch, timeout_milliseconds:=10000);
  end loop;
  return new;
exception when others then
  raise warning 'Unable to queue chat notification: %',sqlstate;
  return new;
end;
$$;
create trigger push_chat after insert on public.chat_messages for each row execute function public.notify_chat();
