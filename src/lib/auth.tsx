import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { supabase } from './supabase';

export type Role = 'coach' | 'wrestler' | 'parent';
export type Profile = { id: string; display_name: string; role: Role };

type AuthState = {
  session: Session | null;
  profile: Profile | null;
  profileError: string;
  loading: boolean;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState('');
  const [loading, setLoading] = useState(Boolean(supabase));

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession()
      .then(({ data }) => { if (active) setSession(data.session); })
      .catch(() => { if (active) setProfileError('Could not restore your session. Try restarting the app.'); })
      .finally(() => { if (active) setLoading(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session || !supabase) return;
    let active = true;
    supabase.from('profiles').select('id, display_name, role').eq('id', session.user.id)
      .single().then(({ data, error }) => {
        if (active) {
          setProfile(data as Profile | null);
          setProfileError(error?.message ?? '');
        }
      });
    return () => { active = false; };
  }, [session]);

  return (
    <AuthContext.Provider value={{ session, profile: session && profile?.id === session.user.id ? profile : null, profileError: session ? profileError : '', loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const state = useContext(AuthContext);
  if (!state) throw new Error('AuthProvider is missing');
  return state;
}
