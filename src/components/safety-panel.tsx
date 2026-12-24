import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Notice, useTheme } from './ui';
import { getSupabase } from '@/lib/supabase';

type Report = { report: string; author: string; reason: string; body: string; attachment: string; submitted: string };
type Props = { team: string; admin: boolean; names: Map<string, string>; close: () => void };

export function SafetyPanel({ team, admin, names, close }: Props) {
  const { uiStyles } = useTheme();
  const [reports, setReports] = useState<Report[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [muted, setMuted] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [revision, refresh] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      const db = getSupabase();
      const blocks = await db.from('chat_blocks').select('target');
      if (!active) return;
      if (blocks.error) throw blocks.error;
      setBlocked(blocks.data.map(row => row.target));
      if (!admin) return;
      const [queue, suspensions] = await Promise.all([
        db.rpc('review_chat', { t: team }),
        db.from('chat_mutes').select('target').eq('team_id', team),
      ]);
      if (!active) return;
      if (queue.error || suspensions.error) throw new Error();
      setReports(queue.data);
      setMuted(suspensions.data.map(row => row.target));
    }
    load().catch(() => { if (active) setError('Unable to load chat safety settings.'); });
    return () => { active = false; };
  }, [admin, team, revision]);

  async function apply(action: PromiseLike<{ error: unknown }>) {
    const result = await action;
    setError(result.error ? 'Could not complete this action.' : '');
    refresh(v => v + 1);
  }

  const db = getSupabase();
  return <>
    <Button title="Back to chats" secondary onPress={close} />
    {error && <Notice error>{error}</Notice>}
    <Notice>Blocking hides messages and attachments between you across all teams. Shared rooms remain open to other people.</Notice>
    <Text style={uiStyles.cardTitle}>Blocked accounts</Text>
    {!blocked.length && <Notice>No blocked accounts.</Notice>}
    {blocked.map(id => <Button key={id} title={'Unblock ' + (names.get(id) ?? 'account ' + id.slice(-6))}
      secondary onPress={() => apply(db.from('chat_blocks').delete().eq('target', id))} />)}
    {admin && <>
      <Notice>Team moderation</Notice>
      <Text style={uiStyles.cardTitle}>Open reports</Text>
      {!reports.length && <Notice>No reports awaiting review.</Notice>}
      {reports.map(r => <View key={r.report} style={uiStyles.card}>
        <Text style={uiStyles.cardTitle}>{names.get(r.author) ?? 'Former teammate'}</Text>
        <Text style={uiStyles.small}>{new Date(r.submitted).toLocaleString()}</Text>
        <Text style={uiStyles.small}>Reported message: {r.body || r.attachment}</Text>
        {!!r.body && !!r.attachment && <Text style={uiStyles.small}>Attachment: {r.attachment}</Text>}
        <Text style={uiStyles.small}>Reason: {r.reason}</Text>
        {names.has(r.author) && !muted.includes(r.author) && <Button title="Suspend posting on this team" secondary
          onPress={() => apply(db.from('chat_mutes').insert({ team_id: team, target: r.author }))} />}
        <Button title="Hide message and resolve" onPress={() => apply(db.rpc('resolve_chat', { p_report: r.report, p_hide: true }))} />
        <Button title="Dismiss report" secondary onPress={() => apply(db.rpc('resolve_chat', { p_report: r.report, p_hide: false }))} />
      </View>)}
      {muted.map(id => <Button key={id} title={'Restore posting for ' + (names.get(id) ?? 'former member')} secondary
        onPress={() => apply(db.from('chat_mutes').delete().eq('team_id', team).eq('target', id))} />)}
    </>}
  </>;
}
