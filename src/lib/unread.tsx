import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { getSupabase } from './supabase';

type Count = { room_id: string; team_id: string; total: number };
const Unread = createContext<{ counts: Count[]; refresh: () => void }>({ counts: [], refresh: () => {} });
export const useUnread = () => useContext(Unread);

export function UnreadProvider({ user, children }: { user?: string; children: ReactNode }) {
  const [counts, setCounts] = useState<Count[]>([]);
  const sequence = useRef(0);
  const refresh = useCallback(() => {
    if (!user) return;
    const request = ++sequence.current;
    getSupabase().rpc('unread_chats').then(({ data, error }) => {
      if (!error && request === sequence.current) setCounts(data);
    });
  }, [user]);

  useEffect(() => {
    if (!user) return;
    refresh();
    const db = getSupabase();
    const channel = db.channel('badges-' + user)
      .on('postgres_changes', { schema: 'public', table: 'chat_messages', event: 'INSERT' }, refresh)
      .subscribe(status => { if (status === 'SUBSCRIBED') refresh(); });
    const app = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { app.remove(); void db.removeChannel(channel); };
  }, [refresh, user]);
  return <Unread.Provider value={{ counts, refresh }}>{children}</Unread.Provider>;
}
