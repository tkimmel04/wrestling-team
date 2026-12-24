begin;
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
commit;
