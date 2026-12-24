import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { openAttachment, pickAttachment, uploadAttachment, type Attachment } from '@/lib/attachments';
import { getSupabase } from '@/lib/supabase';
import { Button, Notice, Screen, useTheme } from './ui';

type Message = {
  id: string; sender_id: string; sent_at: string; body: string;
  file_path: string | null; file_name: string | null;
};
type Props = {
  room: string; user: string; names: Map<string, string>;
  title: string; subtitle: string; back: () => void;
};

export function Conversation({ room, user, names, title, subtitle, back }: Props) {
  const { colors, uiStyles } = useTheme();
  const [messages, setMessages] = useState<Message[]>([]);
  const [limit, setLimit] = useState(50);
  const [refresh, reload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [file, setFile] = useState<Attachment>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<FlatList<Message>>(null);

  useEffect(() => {
    const client = getSupabase();
    let active = true;
    let latest = 0;
    async function load() {
      const request = ++latest;
      const result = await client.from('chat_messages').select('id,sender_id,sent_at,body,file_name,file_path')
        .eq('room_id', room).order('sent_at', { ascending: false }).order('id').limit(limit);
      if (!active || request !== latest) return;
      if (result.error) setError('Unable to load messages.');
      else setMessages(result.data);
      setLoading(false);
    }
    load();
    const channel = client.channel('messages-' + room)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: 'room_id=eq.' + room }, load)
      .subscribe(status => { if (status === 'SUBSCRIBED') load(); });
    return () => { active = false; void client.removeChannel(channel); };
  }, [room, limit, refresh]);

  async function attach() {
    setError('');
    try {
      const picked = await pickAttachment();
      if (picked) setFile(picked);
    } catch (e) { setError(e instanceof Error ? e.message : 'Cannot open file.'); }
  }

  async function send() {
    if (busy || (!text.trim() && !file)) return;
    setBusy(true);
    setError('');
    try {
      const path = file ? await uploadAttachment(room, user, file) : null;
      const result = await getSupabase().from('chat_messages').insert({
        room_id: room, body: text.trim(), file_path: path, file_name: file?.asset.name.slice(0, 255) ?? null,
      });
      if (result.error) throw new Error('Message not sent. Check your connection and chat access.');
      setText('');
      setFile(undefined);
      reload(n => n + 1);
      list.current?.scrollToOffset({ offset: 0 });
    } catch (e) { setError(e instanceof Error ? e.message : 'Message not sent.'); }
    finally { setBusy(false); }
  }

  return <Screen tab="Messages" fixed>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
        <Pressable accessibilityRole="button" onPress={back} style={{ paddingVertical: 14 }}>
          <Text style={{ color: colors.accent }}>Chats</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={uiStyles.cardTitle} numberOfLines={1}>{title}</Text>
          <Text style={uiStyles.small} numberOfLines={2}>{subtitle}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => { setError(''); reload(n => n + 1); }} style={{ paddingVertical: 14 }}>
          <Text style={{ color: colors.accent }}>Refresh</Text>
        </Pressable>
      </View>
      {loading && <ActivityIndicator />}
      {!loading && !messages.length && <Notice>Start the conversation.</Notice>}
      <FlatList ref={list} data={messages} inverted keyExtractor={m => m.id} style={{ flex: 1 }}
        ListFooterComponent={messages.length === limit ? <Button title="Earlier messages" secondary onPress={() => setLimit(n => n + 50)} /> : undefined}
        renderItem={({ item }) => {
          const mine = item.sender_id === user;
          const ink = mine ? '#fff' : colors.ink;
          return <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '88%', marginVertical: 4,
            backgroundColor: mine ? colors.blue : colors.surface, borderRadius: 16, padding: 12, gap: 5 }}>
            <Text style={{ color: ink, fontWeight: '700' }}>{mine ? 'You' : names.get(item.sender_id) ?? 'Former teammate'}</Text>
            {!!item.body && <Text selectable style={{ color: ink, fontSize: 16 }}>{item.body}</Text>}
            {item.file_path && <Pressable accessibilityRole="link" style={{ paddingVertical: 10 }}
              onPress={() => openAttachment(item.file_path!).catch(() => setError('Unable to open this file.'))}>
              <Text style={{ color: ink, textDecorationLine: 'underline' }}>{item.file_name}</Text>
            </Pressable>}
            <Text style={{ color: ink, fontSize: 11 }}>{new Date(item.sent_at).toLocaleString()}</Text>
          </View>;
        }} />
      {error && <Notice error>{error}</Notice>}
      {file && <Pressable accessibilityRole="button" disabled={busy} onPress={() => setFile(undefined)}>
        <Notice>{file.asset.name} / Remove</Notice>
      </Pressable>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
        <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel="Attach file" onPress={attach} style={{ padding: 10 }}>
          <Text style={{ color: colors.accent, fontSize: 24 }}>+</Text>
        </Pressable>
        <TextInput multiline value={text} onChangeText={setText} placeholder="Message" accessibilityLabel="Message"
          editable={!busy} placeholderTextColor={colors.muted} maxLength={4000}
          style={{ flex: 1, backgroundColor: colors.surface, color: colors.ink, borderRadius: 16, padding: 12, maxHeight: 110 }} />
        <Pressable disabled={busy || (!file && !text.trim())} accessibilityRole="button" onPress={send}
          style={{ paddingVertical: 14, paddingHorizontal: 6 }}>
          <Text style={{ color: file || text.trim() ? colors.accent : colors.muted, fontWeight: '700' }}>{busy ? 'Sending...' : 'Send'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  </Screen>;
}
