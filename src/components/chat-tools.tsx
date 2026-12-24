import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { getSupabase } from '@/lib/supabase';
import { Button, Field, Notice, useTheme } from './ui';

export function PrivatePreview({ path }: { path: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let active = true;
    getSupabase().storage.from('chat-files').createSignedUrl(path, 60).then(({ data }) => {
      if (active && data) setUrl(data.signedUrl);
    });
    return () => { active = false; };
  }, [path]);
  if (!url) return null;
  return <Image source={{ uri: url }} cachePolicy="memory" contentFit="contain" accessibilityLabel="Image attachment"
    style={{ width: 196, height: 140, borderRadius: 10 }} onError={() => setUrl('')} />;
}

export type Reaction = { message_id: string; reaction: string; total: number; mine: boolean };
const icons: Record<string, string> = { like: '\u{1F44D}', heart: '\u2764\uFE0F', fire: '\u{1F525}', clap: '\u{1F44F}' };

export function Reactions({ rows, allowed, ink, react, options }: {
  rows: Reaction[]; allowed: boolean; ink: string; react: (key: string) => void; options?: () => void;
}) {
  const [expanded, expand] = useState(false);
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
    {Object.entries(icons).map(([key, icon]) => {
      const row = rows.find(r => r.reaction === key);
      if (!expanded && !row) return null;
      return <Pressable key={key} disabled={!allowed} accessibilityRole="button" accessibilityLabel={key}
        accessibilityState={{ selected: !!row?.mine }} onPress={() => { react(key); expand(false); }}
        style={{ padding: 7, borderRadius: 14, borderWidth: 1, borderColor: row?.mine ? ink : 'transparent' }}>
        <Text style={{ color: ink }}>{icon} {row?.total ?? ''}</Text>
      </Pressable>;
    })}
    {allowed && <Pressable accessibilityRole="button" onPress={() => expand(!expanded)} style={{ padding: 8 }}>
      <Text style={{ color: ink }}>{expanded ? 'Close' : '+ React'}</Text>
    </Pressable>}
    {options && <Pressable accessibilityRole="button" accessibilityLabel="Report or block" onPress={options} style={{ padding: 8 }}>
      <Text style={{ color: ink }}>Options</Text>
    </Pressable>}
  </View>;
}

export function MessageOptions({ message, sender, name, close }: {
  message: string; sender: string; name: string; close: (result?: string) => void;
}) {
  const { uiStyles } = useTheme();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(block: boolean) {
    setBusy(true);
    const db = getSupabase();
    const result = block ? await db.from('chat_blocks').insert({ target: sender })
      : await db.from('chat_reports').insert({ message_id: message, reason: reason.trim() });
    setBusy(false);
    if (result.error) setError(result.error.code === '23505' ? 'Already submitted.' : 'Could not complete this action.');
    else close(block ? 'Account blocked across all teams.' : 'Report submitted for review.');
  }
  return <View style={uiStyles.card}>
    <Text style={uiStyles.cardTitle}>{name}</Text>
    <Notice>Reporting shares this message, the attachment name and your reason with the team owner. Reports about the owner go to the app operator for manual review.</Notice>
    <Field label="Reason for report" value={reason} onChangeText={setReason} maxLength={500} />
    {error && <Notice error>{error}</Notice>}
    <Button title="Submit report" disabled={busy || !reason.trim()} onPress={() => submit(false)} />
    <Button title="Block across all teams" secondary disabled={busy} onPress={() => submit(true)} />
    <Button title="Cancel" secondary disabled={busy} onPress={() => close()} />
  </View>;
}
