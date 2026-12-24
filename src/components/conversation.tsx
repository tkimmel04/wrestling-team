import { useChatStatus } from '@/lib/chat-status';
import { MessageOptions, PrivatePreview, Reactions } from './chat-tools';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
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
  const [atBottom, setAtBottom] = useState(true);
  const [options, setOptions] = useState<Message>();
  const [notice, setNotice] = useState('');
  const live = useChatStatus(room, messages, atBottom);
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
      live.signal(false);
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
      <FlatList ref={list} data={messages.filter(m => live.visible.includes(m.id))} inverted
        onScroll={e => setAtBottom(e.nativeEvent.contentOffset.y < 60)} scrollEventThrottle={150} keyExtractor={m => m.id} style={{ flex: 1 }}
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
              {/\.(jpe?g|png|webp|heic|heif|gif)$/i.test(item.file_path) && <PrivatePreview path={item.file_path} />}
              <Text style={{ color: ink, textDecorationLine: 'underline' }}>{item.file_name}</Text>
            </Pressable>}
            <Text style={{ color: ink, fontSize: 11 }}>{new Date(item.sent_at).toLocaleString()}</Text>
            <Reactions rows={live.reactions.filter(r => r.message_id === item.id)} ink={ink} allowed={live.allowed}
              react={key => live.react(item.id, key).then(err => { if (err) setError('Unable to react.'); })}
              options={mine || !item.sender_id ? undefined : () => setOptions(item)} />
          </View>;
        }} />
      {live.typing.length > 0 && <Text style={uiStyles.small}>{live.typing.map(id => names.get(id) ?? 'Teammate').join(', ')} {live.typing.length === 1 ? 'is' : 'are'} typing...</Text>}
      {notice && <Pressable onPress={() => setNotice('')}><Notice>{notice}</Notice></Pressable>}
      {error && <Notice error>{error}</Notice>}
      {options ? <ScrollView style={{ maxHeight: "85%" }} keyboardShouldPersistTaps="handled"><MessageOptions message={options.id} sender={options.sender_id} name={names.get(options.sender_id) ?? 'Former teammate'}
        close={result => {
          setOptions(undefined);
          if (result) { setNotice(result); live.refresh(); reload(n => n + 1); }
        }} /></ScrollView> : !live.allowed ? <Notice>Posting unavailable. Private chats and two-person teams require eligibility. Check verification, connection or team restrictions.</Notice> : <>
      {file && <Pressable accessibilityRole="button" disabled={busy} onPress={() => setFile(undefined)}>
        <Notice>{file.asset.name} / Remove</Notice>
      </Pressable>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
        <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel="Attach file" onPress={attach} style={{ padding: 10 }}>
          <Text style={{ color: colors.accent, fontSize: 24 }}>+</Text>
        </Pressable>
        <TextInput multiline value={text} onChangeText={v => { setText(v); live.signal(!!v.trim()); }} onBlur={() => live.signal(false)} placeholder="Message" accessibilityLabel="Message"
          editable={!busy} placeholderTextColor={colors.muted} maxLength={4000}
          style={{ flex: 1, backgroundColor: colors.surface, color: colors.ink, borderRadius: 16, padding: 12, maxHeight: 110 }} />
        <Pressable disabled={busy || (!file && !text.trim())} accessibilityRole="button" onPress={send}
          style={{ paddingVertical: 14, paddingHorizontal: 6 }}>
          <Text style={{ color: file || text.trim() ? colors.accent : colors.muted, fontWeight: '700' }}>{busy ? 'Sending...' : 'Send'}</Text>
        </Pressable>
      </View>
      </>}
    </KeyboardAvoidingView>
  </Screen>;
}
