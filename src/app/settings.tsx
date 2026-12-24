import { useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { setAlerts } from '@/lib/notifications';
import { router } from 'expo-router';
import { Switch, Text, View } from 'react-native';
import { Button, Heading, Notice, Screen, useTheme } from '@/components/ui';
import { useAuth } from '@/lib/auth';

export default function Settings() {
  const { profile, session } = useAuth();
  const { colors, darkMode, toggle, failed, uiStyles } = useTheme();
  return <Screen>
    <Heading title="Settings" />
    <View style={uiStyles.card}>
      <Text style={uiStyles.cardTitle}>Account</Text>
      <Text style={uiStyles.small}>Name</Text>
      <Text selectable style={{ color: colors.ink, fontSize: 17 }}>{profile?.display_name ?? '?'}</Text>
      <Text style={uiStyles.small}>Email</Text>
      <Text selectable style={{ color: colors.ink, fontSize: 17 }}>{session?.user.email}</Text>
    </View>
    <View style={[uiStyles.card, { flexDirection: 'row', alignItems: 'center' }]}>
      <Text style={[uiStyles.cardTitle, { flex: 1 }]}>Dark mode</Text>
      <Switch accessibilityLabel="Dark mode" value={darkMode} onValueChange={toggle}
        trackColor={{ true: colors.blue, false: '#78869A' }} />
    </View>
    <ChatAlerts />
    {failed && <Notice error>Could not save or load your theme on this device.</Notice>}
    <Button title="Done" onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} />
  </Screen>;
}

function ChatAlerts() {
  const { uiStyles } = useTheme();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    getSupabase().rpc('chat_alerts').then(({ data, error }) => {
      if (!active) return;
      if (error) setError('Chat notification settings are unavailable.');
      setEnabled(data === true);
      setBusy(false);
    });
    return () => { active = false; };
  }, []);

  async function change(next: boolean) {
    setBusy(true);
    setError('');
    try {
      await setAlerts(next);
      setEnabled(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update alerts.');
    } finally { setBusy(false); }
  }

  return <View style={uiStyles.card}>
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Text style={[uiStyles.cardTitle, { flex: 1 }]}>Chat notifications</Text>
      <Switch accessibilityLabel="Chat notifications" value={enabled} disabled={busy} onValueChange={change} />
    </View>
    <Text style={uiStyles.small}>Notify this phone about new messages while signed in.</Text>
    {error && <Notice error>{error}</Notice>}
  </View>;
}
