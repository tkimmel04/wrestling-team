// Run with the path to an isolated @electric-sql/pglite installation.
const { PGlite } = require(process.argv[2] || '@electric-sql/pglite');
const fs=require('fs'), assert=require('assert/strict')
async function run(){
const db=new PGlite()
const exec=s=>db.exec(s)
const val=async s=>Object.values((await db.query(s)).rows[0])[0]
await exec(`
create role anon; create role authenticated;
create schema auth; create schema storage; create schema net;
create table auth.users(id uuid primary key,raw_user_meta_data jsonb);
create table auth.sessions(id uuid,user_id uuid);
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('session_id',auth.uid())$$;
create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
grant usage on schema auth,storage to authenticated;
grant select,insert on storage.objects to authenticated;
create publication supabase_realtime;
create table pushes(payload jsonb);
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns void language sql as $$insert into public.pushes values(body)$$;
`)
const schema=fs.readFileSync('supabase/schema.sql','utf8').replace('create extension if not exists pg_net with schema extensions;','')
await exec(schema.slice(0,schema.indexOf('-- Team rooms')))
const ids=[1,2,3,4].map(n=>'00000000-0000-0000-0000-00000000000'+n)
for(const id of ids)await exec("insert into auth.users values('"+id+"','{}');insert into auth.sessions values('"+id+"','"+id+"')")
const login=i=>exec("set role authenticated;set test.uid='"+ids[i]+"'")
await login(0)
const team=await val("select create_team('Tigers')")
const code=await val("select invite_code from my_teams()")
await exec('reset role;'+schema.slice(schema.indexOf('-- Team rooms')))
for(const i of [0,1,2,3]){
await login(i)
if(i===1||i===2)await exec("select join_team('"+code+"')")
await exec("select set_chat_alerts('ExpoPushToken[device"+i+"]')")
}
await login(0)
const room=await val('select id from chat_rooms')
assert.equal(await val("select count(*) from chat_people('"+team+"')"),3)
const start=(i,name='null')=>val("select start_chat('"+team+"',array['"+ids[i]+"']::uuid[],"+name+")")
const dm=await start(1)
await start(1,"'125 pounders'")
await assert.rejects(start(3))
const file=dm+'/'+ids[0]+'/abc.png'
await exec("insert into storage.objects values('chat-files','"+file+"');insert into chat_messages(room_id,file_path,file_name) values('"+dm+"','"+file+"','abc.png')")
await login(1)
assert.equal(await start(0),dm)
assert.equal(await val('select count(*) from chat_messages'),1)
assert.equal(await val('select count(*) from storage.objects'),1)
await login(2)
assert.equal(await val('select count(*) from chat_rooms'),1)
assert.equal(await val('select count(*) from chat_messages'),0)
assert.equal(await val('select count(*) from storage.objects'),0)
await assert.rejects(exec("insert into chat_messages(room_id,body) values('"+dm+"','test')"))
await exec("insert into chat_messages(room_id,body) values('"+room+"','test')")
await login(1)
await exec("select set_chat_alerts(null)")
await login(0)
await exec("insert into chat_messages(room_id,body) values('"+dm+"','muted')")
await exec("reset role;delete from team_members where user_id='"+ids[1]+"'")
await login(1)
assert.equal(await val('select count(*) from chat_rooms'),0)
assert.equal(await val('select count(*) from storage.objects'),0)
await login(3)
assert.equal(await val('select count(*) from chat_rooms'),0)
await exec('reset role')
const batches=(await db.query('select payload from pushes')).rows
assert.deepEqual(batches.map(b=>b.payload.length),[1,2])
assert.equal(batches[0].payload[0].to,'ExpoPushToken[device1]')
console.log('Chat SQL checks passed')
await db.close()
}
run().catch(e=>{console.error(e.message,e.detail,e.where,e.position);process.exit(1)})