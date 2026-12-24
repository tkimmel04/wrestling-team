import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Reaction } from '@/components/chat-tools';
import { getSupabase } from './supabase';
import { useUnread } from './unread';

type Status = { allowed: boolean; typing: string[]; reactions: Reaction[]; visible: string[] };
const empty: Status = { allowed: false, typing: [], reactions: [], visible: [] };

export function useChatStatus(room: string, messages: { id: string }[], atBottom: boolean) {
  const { refresh } = useUnread();
  const [status, setStatus] = useState<Status>(empty);
  const [revision, update] = useState(0);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const lastSignal = useRef(0);
  const latest = messages[0]?.id;
  const isVisible = status.visible.includes(latest);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!focused || !active || !latest || !atBottom || !isVisible) return;
    getSupabase().rpc('chat_signal', { p_room: room, p_seen: latest }).then(({ error }) => {
      if (!error) refresh();
    });
  }, [room, latest, atBottom, active, focused, refresh, isVisible]);

  useEffect(() => {
    if (!focused || !active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const { data, error } = await getSupabase().rpc('chat_status', { p_room: room, p_ids: messages.map(m => m.id) });
      if (stopped) return;
      setStatus(error ? empty : data);
      timer = setTimeout(poll, 2500);
    }
    poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [room, messages, revision, focused, active]);

  function typing(on: boolean) {
    if (on && Date.now() - lastSignal.current < 2000) return;
    lastSignal.current = on ? Date.now() : 0;
    void getSupabase().rpc('chat_signal', { p_room: room, p_typing: on }).then(() => {});
  }
  async function react(id: string, reaction: string) {
    const { error } = await getSupabase().rpc('react_chat', { p_message: id, p_reaction: reaction });
    update(n => n + 1);
    return error;
  }
  return { ...status, signal: typing, react, refresh };
}
