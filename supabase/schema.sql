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

-- Only a trusted operator can record age checks. Never trust profile metadata.
create table public.chat_verification (
  user_id uuid primary key references public.profiles on delete cascade,
  band text not null check (band in ('adult','youth')),
  valid_until date not null
);
create table public.chat_blocks (
  actor uuid not null default auth.uid() references public.profiles on delete cascade,
  target uuid not null references public.profiles on delete cascade,
  primary key(actor,target), check(actor<>target)
);
create table public.chat_mutes (
  team_id uuid references public.teams on delete cascade,
  target uuid references public.profiles on delete cascade,
  primary key(team_id,target)
);
create table public.chat_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages on delete cascade,
  reporter uuid default auth.uid() references public.profiles on delete set null,
  reason text not null check(length(trim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique(message_id,reporter)
);
alter table public.chat_messages add column hidden boolean not null default false;
create table public.chat_activity (
  room_id uuid references public.chat_rooms on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  seen_at timestamptz,
  typing_until timestamptz,
  primary key(room_id,user_id)
);
create table public.chat_reactions (
  message_id uuid references public.chat_messages on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  reaction text not null check(reaction in ('like','heart','fire','clap')),
  primary key(message_id,user_id)
);
alter table public.chat_verification enable row level security;
alter table public.chat_blocks enable row level security;
alter table public.chat_mutes enable row level security;
alter table public.chat_reports enable row level security;
alter table public.chat_activity enable row level security;
alter table public.chat_reactions enable row level security;
revoke all on public.chat_verification,public.chat_blocks,public.chat_mutes,public.chat_reports,
  public.chat_activity,public.chat_reactions from public,anon,authenticated;

grant select,delete on public.chat_blocks to authenticated;
grant insert(target) on public.chat_blocks to authenticated;
create policy "Own blocks" on public.chat_blocks for all to authenticated
using(actor=auth.uid()) with check(actor=auth.uid() and exists(
  select 1 from public.team_members m where m.user_id=target and public.is_team_member(m.team_id)
));

create function public.chat_blocked(other_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.chat_blocks
    where (actor=auth.uid() and target=other_user) or (target=auth.uid() and actor=other_user));
$$;

create function public.chat_allowed(t uuid, k text, ids uuid[]) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare members int; adults int; youth int;
begin
  if not public.is_team_member(t) or exists(select 1 from public.chat_mutes where team_id=t and target=auth.uid())
    then return false; end if;
  -- A two-person team should not allow a restricted pair to bypass the DM check.
  if k='team' then
    select array_agg(user_id) into ids from public.team_members m
      where m.team_id=t and not public.chat_blocked(m.user_id)
      and not exists(select 1 from public.chat_mutes where team_id=t and target=m.user_id);
    if cardinality(ids)<>2 then return true; end if;
    k:='direct';
  end if;
  if not (auth.uid()=any(ids)) then return false; end if;
  select count(*),count(*) filter(where v.band='adult'),count(*) filter(where v.band='youth' and m.role<>'admin')
    into members,adults,youth
    from public.team_members m left join public.chat_verification v on v.user_id=m.user_id and v.valid_until>=current_date
    where m.team_id=t and m.user_id=any(ids) and not public.chat_blocked(m.user_id)
      and not exists(select 1 from public.chat_mutes where team_id=t and target=m.user_id);
  if k='direct' then return members=2 and (adults=2 or youth=2); end if;
  return k='group' and members>=3 and (adults>=2 or youth=members);
end;
$$;

create function public.can_chat(p_room text) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce((select public.chat_allowed(team_id,kind,participants)
    from public.chat_rooms where id::text=p_room and (kind='team' or auth.uid()=any(participants))),false);
$$;

create function public.check_chat_creation() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.kind<>'team' and (not public.chat_allowed(new.team_id,new.kind,new.participants)
    or exists(select 1 from unnest(new.participants) u where public.chat_blocked(u))) then
    raise exception 'Private chat unavailable. Check membership and age verification.';
  end if;
  return new;
end;
$$;
create trigger check_chat_creation before insert on public.chat_rooms
for each row execute function public.check_chat_creation();

create policy "Hide moderated and blocked posts" on public.chat_messages as restrictive for select to authenticated
using(not hidden and not public.chat_blocked(sender_id));
create policy "Eligible senders" on public.chat_messages as restrictive for insert to authenticated
with check(public.can_chat(room_id::text));
create policy "Eligible uploaders" on storage.objects as restrictive for insert to authenticated
with check(bucket_id<>'chat-files' or public.can_chat(split_part(name,'/',1)));

-- Storage reads for posted files follow message visibility. Reject hidden paths even for uploaders.
create function public.chat_file_visible(path text) returns boolean
language sql stable security definer set search_path='' as $$
  select case when exists(select 1 from public.chat_messages where file_path=path)
    then exists(select 1 from public.chat_messages where file_path=path and not hidden and not public.chat_blocked(sender_id))
    else split_part(path,'/',2)=auth.uid()::text end;
$$;
create policy "Hide blocked attachments" on storage.objects as restrictive for select to authenticated
using(bucket_id<>'chat-files' or public.chat_file_visible(name));

grant insert(message_id,reason) on public.chat_reports to authenticated;
create policy "Report visible messages" on public.chat_reports for insert to authenticated
with check(reporter=auth.uid() and exists(select 1 from public.chat_messages m
  where m.id=message_id and m.sender_id<>auth.uid()));

-- Team owners receive only reported content, never the reporter ID or the full chat.
create function public.review_chat(t uuid)
returns table(report uuid, author uuid, reason text, body text, attachment text, submitted timestamptz)
language sql stable security definer set search_path='' as $$
  select a.id,m.sender_id,a.reason,m.body,m.file_name,a.created_at
  from public.chat_reports a join public.chat_messages m on m.id=a.message_id
  join public.chat_rooms r on r.id=m.room_id join public.teams team on team.id=r.team_id
  where team.id=t and team.owner_id=auth.uid() and m.sender_id is distinct from auth.uid()
    and a.resolved_at is null order by a.created_at;
$$;
create function public.resolve_chat(p_report uuid, p_hide boolean) returns void
language plpgsql security definer set search_path='' as $$
declare msg uuid;
begin
  select m.id into msg from public.chat_reports a join public.chat_messages m on m.id=a.message_id
    join public.chat_rooms r on r.id=m.room_id join public.teams t on t.id=r.team_id
    where a.id=p_report and t.owner_id=auth.uid() and m.sender_id is distinct from auth.uid() and a.resolved_at is null;
  if msg is null then raise exception 'Report unavailable'; end if;
  if p_hide then update public.chat_messages set hidden=true where id=msg; end if;
  update public.chat_reports set resolved_at=now() where id=p_report or (p_hide and message_id=msg);
end;
$$;
grant select,insert,delete on public.chat_mutes to authenticated;
create policy "Owners manage posting suspensions" on public.chat_mutes for all to authenticated
using(exists(select 1 from public.teams t where t.id=team_id and t.owner_id=auth.uid()))
with check(target<>auth.uid() and exists(select 1 from public.teams t where t.id=team_id and t.owner_id=auth.uid())
  and exists(select 1 from public.team_members m where m.team_id=chat_mutes.team_id and m.user_id=target));

create function public.unread_chats() returns table(room_id uuid,team_id uuid,total bigint)
language sql stable security invoker set search_path='' as $$
  select r.id,r.team_id,count(*) from public.chat_rooms r join public.chat_messages m on m.room_id=r.id
    left join public.chat_activity a on a.room_id=r.id and a.user_id=auth.uid()
  where m.sender_id<>auth.uid() and m.sent_at>coalesce(a.seen_at,'-infinity'::timestamptz)
  group by r.id,r.team_id;
$$;
grant select on public.chat_activity to authenticated;
create policy "Own activity" on public.chat_activity for select to authenticated using(user_id=auth.uid());

create function public.chat_signal(p_room uuid,p_seen uuid default null,p_typing boolean default null)
returns void language plpgsql security definer set search_path='' as $$
declare stamp timestamptz;
begin
  if not exists(select 1 from public.chat_rooms where id=p_room and public.is_team_member(team_id)
      and (kind='team' or auth.uid()=any(participants))) then raise exception 'No access'; end if;
  if p_typing and not public.can_chat(p_room::text) then raise exception 'Posting disabled'; end if;
  select sent_at into stamp from public.chat_messages where id=p_seen and room_id=p_room
    and not hidden and not public.chat_blocked(sender_id);
  insert into public.chat_activity(room_id,user_id,seen_at,typing_until)
  values(p_room,auth.uid(),stamp,case when p_typing then now()+interval '5 seconds' end)
  on conflict(room_id,user_id) do update set seen_at=greatest(chat_activity.seen_at,excluded.seen_at),
    typing_until=case when p_typing is null then chat_activity.typing_until else excluded.typing_until end;
end;
$$;

create function public.react_chat(p_message uuid,p_reaction text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.chat_messages where id=p_message and not hidden
    and not public.chat_blocked(sender_id) and public.can_chat(room_id::text)) then raise exception 'No access'; end if;
  delete from public.chat_reactions where message_id=p_message and user_id=auth.uid() and reaction=p_reaction;
  if not found then
    insert into public.chat_reactions values(p_message,auth.uid(),p_reaction)
    on conflict(message_id,user_id) do update set reaction=excluded.reaction;
  end if;
end;
$$;

create function public.chat_status(p_room uuid,p_ids uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
  with visible as (
    select m.id from public.chat_messages m join public.chat_rooms r on r.id=m.room_id
    where r.id=p_room and public.is_team_member(r.team_id) and (r.kind='team' or auth.uid()=any(r.participants))
      and m.id=any(p_ids) and not m.hidden and not public.chat_blocked(m.sender_id)
  )
  select jsonb_build_object(
    'allowed',public.can_chat(p_room::text),
    'visible',array(select id from visible),
    'typing',array(select a.user_id from public.chat_activity a join public.chat_rooms r on r.id=a.room_id
      where r.id=p_room and a.typing_until>now() and a.user_id<>auth.uid()
      and public.is_team_member(r.team_id) and (r.kind='team' or auth.uid()=any(r.participants))
      and not public.chat_blocked(a.user_id)),
    'reactions',coalesce((select jsonb_agg(x) from (
      select message_id,reaction,count(*) as total,bool_or(user_id=auth.uid()) as mine
      from public.chat_reactions where message_id in (select id from visible)
      and not public.chat_blocked(user_id) group by message_id,reaction
    ) x),'[]'::jsonb)
  );
$$;
revoke all on function public.chat_allowed(uuid,text,uuid[]) from public,anon,authenticated;
revoke all on function public.chat_blocked(uuid),public.can_chat(text),public.chat_file_visible(text),
  public.review_chat(uuid),public.resolve_chat(uuid,boolean),public.unread_chats(),
  public.chat_signal(uuid,uuid,boolean),public.react_chat(uuid,text),public.chat_status(uuid,uuid[]) from public,anon;
grant execute on function public.chat_blocked(uuid),public.can_chat(text),public.chat_file_visible(text),
  public.review_chat(uuid),public.resolve_chat(uuid,boolean),public.unread_chats(),
  public.chat_signal(uuid,uuid,boolean),public.react_chat(uuid,text),public.chat_status(uuid,uuid[]) to authenticated;

create or replace function public.notify_chat() returns trigger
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
      where not public.chat_blocked(m.user_id) and r.id=new.room_id and m.user_id<>new.sender_id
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
