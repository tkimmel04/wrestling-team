import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { EventForm } from '@/components/event-form';
import { Button, Heading, Notice, Screen, useTheme } from '@/components/ui';
import { clock, dayKey, types, weighInTimes, type TeamEvent } from '@/lib/calendar';
import { getSupabase } from '@/lib/supabase';

type Team = { id: string; name: string; role: string };
type Entry = TeamEvent & { team_id: string; parent: { title: string } | null };

export default function CalendarRoute() {
  const { team } = useLocalSearchParams<{ team?: string }>();
  return <Calendar key={team} team={team ?? ""} />;
}

function Calendar({ team }: { team: string }) {
  const { colors, uiStyles } = useTheme();
  const [day, setDay] = useState(() => new Date());
  const [events, setEvents] = useState<Entry[]>([]);
  const [memberships, setMemberships] = useState<Team[]>([]);
  const [filter, setFilter] = useState(team);
  const [draft, setDraft] = useState<{ target: Team; parent?: Entry }>();
  const [revision, refresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const year = day.getFullYear();
  const month = day.getMonth();
  const visible = events.filter(e => !filter || e.team_id === filter);
  const owned = memberships.filter(t => t.role === 'admin' && (!filter || filter === t.id));

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      const db = getSupabase();
      const teams = await db.rpc('my_teams');
      if (!active) return;
      if (teams.error) throw teams.error;
      setMemberships(teams.data as Team[]);
      const rows = await db.from('team_events')
        .select('id,team_id,title,kind,location,comments,starts_at,ends_at,parent_id')
        .gte('starts_at', new Date(year, month, 1).toISOString())
        .lt('starts_at', new Date(year, month + 1, 1).toISOString())
        .order('starts_at');
      if (rows.error) throw rows.error;
      const entries = rows.data as (TeamEvent & { team_id: string })[];
      const parents = new Map(entries.map(e => [e.id, { title: e.title }]));
      const missing = entries.flatMap(e => e.parent_id && !parents.has(e.parent_id) ? [e.parent_id] : []);
      if (missing.length) {
        const extra = await db.from('team_events').select('id,title').in('id', missing);
        if (extra.error) throw extra.error;
        extra.data.forEach(e => parents.set(e.id, { title: e.title }));
      }
      if (active) setEvents(entries.map(e => ({ ...e, parent: parents.get(e.parent_id ?? '') ?? null })));
    }
    load().catch(() => {
      if (active) {
        setEvents([]);
        setError('Could not open this calendar. Check team access and your connection.');
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [month, year, revision]);

  const offset = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const marked = new Set(visible.map(event => dayKey(new Date(event.starts_at))));
  const selected = visible.filter(event => dayKey(new Date(event.starts_at)) === dayKey(day));
  const label = day.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  const today = new Date();

  function shift(delta: number) {
    setDay(new Date(year, month + delta, 1, 12));
  }

  return <Screen tab="Calendar">
    <Heading title={draft ? 'New event' : 'Calendar'} subtitle={draft?.target.name} />
    {!draft && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {[{ id: '', name: 'All teams' }, ...memberships].map(t =>
        <Pressable key={t.id} accessibilityRole="radio" accessibilityState={{ checked: filter === t.id }}
          style={{ padding: 12, maxWidth: '100%', borderRadius: 18, backgroundColor: filter === t.id ? colors.blue : colors.surface }}
          onPress={() => setFilter(t.id)}>
          <Text style={{ color: filter === t.id ? '#fff' : colors.ink }}>{t.name}</Text>
        </Pressable>)}
    </View>}
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => shift(-1)} style={{ padding: 12 }}>
        <Text style={{ color: colors.accent, fontSize: 20 }}>{'<'}</Text>
      </Pressable>
      <Text style={uiStyles.cardTitle}>{day.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => shift(1)} style={{ padding: 12 }}>
        <Text style={{ color: colors.accent, fontSize: 20 }}>{'>'}</Text>
      </Pressable>
    </View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 18 }}>
      {['Su','Mo','Tu','We','Th','Fr','Sa'].map(name =>
        <Text key={name} style={[uiStyles.small, { width: '14.2857%', textAlign: 'center' }]}>{name}</Text>)}
      {Array.from({ length: offset + days }, (_, i) => {
        const n = i - offset + 1;
        if (n < 1) return <View key={i} style={{ width: '14.2857%' }} />;
        const date = new Date(year, month, n, 12);
        const chosen = n === day.getDate();
        const hasEvents = marked.has(dayKey(date));
        return <Pressable key={i} accessibilityRole="button" accessibilityState={{ selected: chosen }}
          accessibilityLabel={date.toDateString() + (hasEvents ? ', scheduled events' : '')}
          onPress={() => setDay(date)} style={{ width: '14.2857%', minHeight: 44, borderRadius: 12,
            justifyContent: 'center', alignItems: 'center', backgroundColor: chosen ? colors.blue : colors.bg }}>
          <Text style={{ fontWeight: '600', color: chosen ? '#fff' : dayKey(date) === dayKey(today) ? colors.accent : colors.ink }}>{n}</Text>
          <View style={{ width: 5, height: 5, borderRadius: 3, marginTop: 3,
            backgroundColor: hasEvents ? chosen ? '#fff' : colors.accent : 'transparent' }} />
        </Pressable>;
      })}
    </View>
    <Text style={uiStyles.cardTitle}>{label}</Text>
    <Text style={uiStyles.small}>Times in {Intl.DateTimeFormat().resolvedOptions().timeZone}</Text>
    {error && <Notice error>{error}</Notice>}
    {draft ? <EventForm day={day} team={draft.target.id} parent={draft.parent} close={saved => {
      setDraft(undefined);
      if (saved) refresh(v => v + 1);
    }} /> : <>
      {loading ? <ActivityIndicator color={colors.accent} /> : !error && <>
        {owned.map(target => <Button key={target.id} title={filter ? '+ Add event' : '+ Add event for ' + target.name}
          onPress={() => setDraft({ target })} />)}
        {!selected.length && <Notice>No events scheduled for this day.</Notice>}
        {selected.map(event => <View key={event.id} style={[uiStyles.card, { marginTop: 12 }]}>
          <Text style={{ color: colors.accent, fontWeight: '700', marginBottom: 6 }}>
            {clock(new Date(event.starts_at))} - {clock(new Date(event.ends_at))}
          </Text>
          <Text style={uiStyles.small}>{memberships.find(t => t.id === event.team_id)?.name}</Text>
          <Text style={uiStyles.cardTitle}>{event.title}</Text>
          {event.title !== types[event.kind] && <Text style={uiStyles.small}>{types[event.kind]}</Text>}
          {event.parent && <Text style={uiStyles.small}>For {event.parent.title}</Text>}
          {!!event.location && <Text style={uiStyles.small}>Location: {event.location}</Text>}
          {!!event.comments && <Text style={uiStyles.small}>{event.comments}</Text>}
          {event.kind !== 'weigh_in' && owned.filter(t => t.id === event.team_id).map(target => <Button key={target.id} title="+ Add weigh-in" secondary onPress={() => {
            setDay(weighInTimes(event).start);
            setDraft({ target, parent: event });
          }} />)}
        </View>)}
      </>}
      <Button title="Today" secondary onPress={() => setDay(new Date())} />
      <Button title="Refresh" secondary onPress={() => refresh(v => v + 1)} disabled={loading} />
    </>}
  </Screen>;
}
