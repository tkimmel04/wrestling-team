import { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { atTime, clock, dayKey, excludeDates, types, weeks, weighInTimes, type Kind, type TeamEvent } from '@/lib/calendar';
import { getSupabase } from '@/lib/supabase';
import { Button, Field, Notice, useTheme } from './ui';

type Props = {
  team: string;
  day: Date;
  parent?: TeamEvent;
  close: (refresh: boolean) => void;
};

export function EventForm({ team, day, parent, close }: Props) {
  const { colors, uiStyles } = useTheme();
  const times = parent && weighInTimes(parent);
  const [kind, setKind] = useState<Kind>(parent ? 'weigh_in' : 'practice');
  const [title, setTitle] = useState('');
  const [start, setStart] = useState(times ? clock(times.start) : '4:00 PM');
  const [end, setEnd] = useState(times ? clock(times.end) : '5:30 PM');
  const [location, setLocation] = useState(parent?.location ?? '');
  const [comments, setComments] = useState('');
  const [repeat, setRepeat] = useState(false);
  const [count, setCount] = useState('4');
  const [days, setDays] = useState<number[]>();
  const [skipped, setSkipped] = useState(new Set<string>());
  const [show, setShow] = useState(false);
  const [page, setPage] = useState(0);
  const weekdays = days ?? [day.getDay()];
  const recurring = kind === 'practice' && repeat;
  const candidates = recurring ? weeks(day, Number(count), weekdays) : [day];
  const dates = recurring ? excludeDates(candidates, skipped) : candidates;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!dates.length) {
      setError('Choose at least one practice date and a duration of 1 to 52 weeks.');
      return;
    }
    const rows = [];
    for (const date of dates) {
      const from = atTime(date, start);
      const to = atTime(date, end);
      if (!from || !to || to <= from) {
        setError('Use times like 4:00 PM or 16:00. End must be later on the same day.');
        return;
      }
      rows.push({
        team_id: team, kind, title: title.trim() || types[kind],
        starts_at: from.toISOString(), ends_at: to.toISOString(),
        location: location.trim(), comments: comments.trim(), parent_id: parent?.id ?? null,
      });
    }
    setBusy(true);
    try {
      const result = await getSupabase().from('team_events').insert(rows);
      if (result.error) throw result.error;
      close(true);
    } catch {
      setError('Unable to save. Check your connection and coach access.');
      setBusy(false);
    }
  }

  return <View>
    {parent ? <Notice>Weigh-in for {parent.title}</Notice> :
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 16 }}>
        {(Object.keys(types) as Kind[]).map(key =>
          <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: key === kind }}
            onPress={() => setKind(key)}
            style={{ padding: 13, borderRadius: 12, backgroundColor: kind === key ? colors.blue : colors.surface }}>
            <Text style={{ color: kind === key ? '#fff' : colors.ink }}>{types[key]}</Text>
          </Pressable>)}
      </View>}
    <Field label="Event name" placeholder={types[kind]} value={title} onChangeText={setTitle} maxLength={120} />
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <View style={{ flex: 1 }}><Field label="Start" value={start} onChangeText={setStart} selectTextOnFocus /></View>
      <View style={{ flex: 1 }}><Field label="End" value={end} onChangeText={setEnd} selectTextOnFocus /></View>
    </View>
    {kind === 'practice' && <View style={uiStyles.card}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={[uiStyles.cardTitle, { flex: 1 }]}>Repeat weekly</Text>
        <Switch accessibilityLabel="Repeat weekly" value={repeat} onValueChange={setRepeat} />
      </View>
      {repeat && <>
        <Text style={uiStyles.small}>Choose practice days</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginVertical: 8 }}>
          {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((label, i) => {
            const checked = weekdays.includes(i);
            return <Pressable key={label} accessibilityRole="checkbox" accessibilityState={{ checked }}
              onPress={() => setDays(checked ? weekdays.filter(n => n !== i) : [...weekdays, i])}
              style={{ minWidth: 42, flexGrow: 1, alignItems: 'center', paddingVertical: 13, borderRadius: 10,
                backgroundColor: checked ? colors.blue : colors.bg }}>
              <Text style={{ color: checked ? '#fff' : colors.ink }}>{label}</Text>
            </Pressable>;
          })}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <Pressable style={{ paddingVertical: 12 }} accessibilityRole="button" onPress={() => setDays([1,2,3,4,5])}>
            <Text style={{ color: colors.accent }}>Monday - Friday</Text>
          </Pressable>
          <Pressable style={{ paddingVertical: 12 }} accessibilityRole="button" onPress={() => setDays([day.getDay()])}>
            <Text style={{ color: colors.accent }}>Only {day.toLocaleDateString('en-US', { weekday: 'long' })}</Text>
          </Pressable>
        </View>
        <Field label="Weeks from selected date (1-52)" value={count} onChangeText={v => { setCount(v); setPage(0); }}
          keyboardType="number-pad" selectTextOnFocus maxLength={2} />
        <Text style={uiStyles.cardTitle}>{dates.length} practices</Text>
        {dates.length > 0 && <Text style={uiStyles.small}>
          {dates[0].toDateString()} - {dates[dates.length - 1].toDateString()}
        </Text>}
        {candidates.length > 0 && <Button secondary title={show ? 'Hide dates' : 'Review or skip dates'} onPress={() => setShow(!show)} />}
        {show && candidates.length > 0 && <>
          <Notice>Uncheck a date to skip just that practice.</Notice>
          {candidates.slice(page * 10, page * 10 + 10).map(date => {
            const key = dayKey(date);
            const checked = !skipped.has(key);
            return <Pressable key={key} accessibilityRole="checkbox" accessibilityState={{ checked }}
              style={{ paddingVertical: 13, borderBottomWidth: 1, borderColor: colors.line }}
              onPress={() => {
                const next = new Set(skipped);
                if (checked) next.add(key);
                else next.delete(key);
                setSkipped(next);
              }}>
              <Text style={{ color: checked ? colors.ink : colors.muted }}>
                {checked ? '\u2611  ' : '\u2610  '}{date.toDateString()}{!checked && ' (skipped)'}
              </Text>
            </Pressable>;
          })}
          {page > 0 && <Button secondary title="Earlier dates" onPress={() => setPage(page - 1)} />}
          {(page + 1) * 10 < candidates.length && <Button secondary title="Later dates" onPress={() => setPage(page + 1)} />}
        </>}
      </>}
    </View>}
    <Field label="Location (optional)" value={location} onChangeText={setLocation} maxLength={240} />
    <Field label="Comments for the team" value={comments} onChangeText={setComments}
      multiline maxLength={2000} placeholder="What should everyone bring?" />
    <Text style={uiStyles.small}>Everyone on the team can read this. Keep individual weights private.</Text>
    {error && <Notice error>{error}</Notice>}
    <Button title={busy ? 'Saving...' : recurring ? 'Save practices (' + dates.length + ')' : 'Save to calendar'} onPress={save} disabled={busy} />
    <Button title="Cancel" secondary onPress={() => close(false)} disabled={busy} />
  </View>;
}
