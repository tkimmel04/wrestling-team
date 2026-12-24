import { useUnread } from '@/lib/unread';
import { SafetyPanel } from '@/components/safety-panel';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Field, Heading, Notice, Screen, useTheme } from '@/components/ui';
import { Conversation } from '@/components/conversation';
import { useAuth } from '@/lib/auth';
import { getSupabase } from '@/lib/supabase';

type Team = { id: string; name: string; role: string };
type Person = { id: string; display_name: string; role: string };
type Room = { id: string; title: string; participants: string[]; kind: 'team' | 'group' | 'direct' };

export default function Messages() {
  const { session } = useAuth();
  const [teams, setTeams] = useState<Team[]>([]);
  const [team, setTeam] = useState<Team>();
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    getSupabase().rpc('my_teams').then(({ data, error }) => {
      setTeams(data ?? []);
      setTeam(data?.[0]);
      setError(!!error);
      setLoading(false);
    });
  }, []);
  if (!session) return null;
  if (!team) return <Screen tab="Messages">
    <Heading title="Messages" />
    <Notice error={error}>{loading ? 'Loading teams...' : error ? 'Unable to load teams.' : 'Join or create a team on Home to start chatting.'}</Notice>
  </Screen>;
  return <Inbox key={team.id + session.user.id} user={session.user.id} team={team} teams={teams} choose={setTeam} />;
}

function Inbox({ user, team, teams, choose }: { user: string; team: Team; teams: Team[]; choose: (t: Team) => void }) {
  const { colors, uiStyles } = useTheme();
  const [safety, showSafety] = useState(false);
  const { counts, refresh } = useUnread();
  const unread = (id: string) => counts.find(c => c.room_id === id)?.total ?? 0;
  const teamUnread = (id: string) => counts.reduce((n, c) => n + (c.team_id === id ? Number(c.total) : 0), 0);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [roomId, setRoomId] = useState('');
  const [mode, setMode] = useState<'direct' | 'group'>();
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, reload] = useState(0);
  const names = new Map(people.map(p => [p.id, p.display_name]));
  const room = rooms.find(r => r.id === roomId);
  function title(r: Room) {
    if (r.kind !== 'direct') return r.title;
    return names.get(r.participants.find(id => id !== user) ?? '') ?? 'Former teammate';
  }

  useEffect(() => {
    const client = getSupabase();
    let active = true;
    let version = 0;
    async function load() {
      const request = ++version;
      const [members, chats] = await Promise.all([
        client.rpc('chat_people', { p_team: team.id }),
        client.from('chat_rooms').select('id,title,participants,kind').eq('team_id', team.id).order('created_at'),
      ]);
      if (!active || request !== version) return;
      if (members.error || chats.error) {
        setError('Could not load chats. Check your connection and the chat migration.');
        return;
      }
      setPeople(members.data);
      setRooms(chats.data);
      setError('');
    }
    load();
    const channel = client.channel('rooms-' + team.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_rooms', filter: 'team_id=eq.' + team.id }, load)
      .subscribe(status => { if (status === 'SUBSCRIBED') load(); });
    return () => { active = false; void client.removeChannel(channel); };
  }, [team.id, revision]);

  function reset() {
    setMode(undefined);
    setName('');
    setSelected([]);
    setError('');
  }

  async function create(ids: string[]) {
    setBusy(true);
    const result = await getSupabase().rpc('start_chat', {
      p_team: team.id, p_users: ids, p_title: mode === 'group' ? name.trim() : null,
    });
    setBusy(false);
    if (result.error) { setError('Chat unavailable. Check membership, age verification and posting permissions.'); return; }
    reset();
    setRoomId(result.data);
    reload(n => n + 1);
  }

  if (safety) return <Screen tab="Messages">
    <Heading title="Chat safety" subtitle={team.name} />
    <SafetyPanel team={team.id} names={names} admin={team.role === 'admin'}
      close={() => { showSafety(false); refresh(); reload(n => n + 1); }} />
  </Screen>;

  if (room) return <Conversation key={room.id} user={user} room={room.id} title={title(room)}
    subtitle={team.name + (room.kind === 'group' ? ' / ' + room.participants.map(id => names.get(id) ?? 'Former teammate').join(', ') : '')}
    names={names} back={() => { setRoomId(''); reload(n => n + 1); }} />;

  return <Screen tab="Messages">
    <Heading title={mode === 'group' ? 'New group' : mode ? 'Direct message' : 'Messages'} subtitle={team.name} />
    {error && <Notice error>{error}</Notice>}
    {mode ? <>
      {mode === 'group' && <Field label="Group name" placeholder="125 pounders" value={name} onChangeText={setName} maxLength={80} />}
      <Notice>{mode === 'direct' ? 'Direct messages require verified adults together or verified youth teammates together.' : 'Include at least three people, including yourself. Groups need two verified adults or all verified youth teammates.'}</Notice>
      {people.length < 2 && <Notice>No other teammates yet.</Notice>}
      {people.filter(p => p.id !== user).map(p => {
        const checked = selected.includes(p.id);
        return <Pressable key={p.id} disabled={busy} accessibilityRole={mode === 'group' ? 'checkbox' : 'button'}
          accessibilityState={{ checked }} style={[uiStyles.card, checked && { borderColor: colors.accent }]}
          onPress={() => mode === 'direct' ? create([p.id]) :
            setSelected(checked ? selected.filter(id => id !== p.id) : [...selected, p.id])}>
          <Text style={uiStyles.cardTitle}>{p.display_name}</Text>
          <Text style={uiStyles.small}>{p.role === 'admin' ? 'Coach' : p.role}{checked ? ' / Selected' : ''}</Text>
        </Pressable>;
      })}
      {mode === 'group' && <Button title={'Create group (' + (selected.length + 1) + ')'} disabled={busy || !name.trim() || selected.length < 2}
        onPress={() => create(selected)} />}
      <Button title="Cancel" secondary disabled={busy} onPress={reset} />
    </> : <>
      {teams.length > 1 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
        {teams.map(t => <Pressable key={t.id} accessibilityRole="button" accessibilityState={{ selected: team.id === t.id }}
          style={{ padding: 12, borderRadius: 20, backgroundColor: team.id === t.id ? colors.blue : colors.surface }}
          onPress={() => choose(t)}>
          <Text style={{ color: t.id === team.id ? '#fff' : colors.ink }}>{t.name}{teamUnread(t.id) > 0 ? ' (' + teamUnread(t.id) + ')' : ''}</Text>
        </Pressable>)}
      </View>}
      {rooms.map(r => <Pressable key={r.id} accessibilityRole="button" style={uiStyles.card} onPress={() => setRoomId(r.id)}>
        <Text style={uiStyles.cardTitle}>{title(r)}{unread(r.id) > 0 ? '  /  ' + unread(r.id) + ' unread' : ''}</Text>
        <Text style={uiStyles.small}>{r.kind === 'team' ? 'Everyone on this team' : r.kind === 'direct' ? 'Direct message' : 'Group / ' + r.participants.length + ' members'}</Text>
      </Pressable>)}
      <Button title="New direct message" onPress={() => setMode('direct')} />
      <Button title="New group" secondary onPress={() => setMode('group')} />
      <Button title={team.role === 'admin' ? 'Safety and moderation' : 'Chat safety'} secondary onPress={() => showSafety(true)} />
      <Button title="Refresh" secondary onPress={() => { refresh(); reload(n => n + 1); }} />
    </>}
  </Screen>;
}
