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
    {failed && <Notice error>Could not save or load your theme on this device.</Notice>}
    <Button title="Done" onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} />
  </Screen>;
}
