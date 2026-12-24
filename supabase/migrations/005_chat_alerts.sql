begin;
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
commit;
