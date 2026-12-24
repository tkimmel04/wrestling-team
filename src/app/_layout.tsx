import { UnreadProvider } from '@/lib/unread';
import { useEffect } from 'react';
import { prepareAlerts } from '@/lib/notifications';
import { ThemeProvider, useTheme } from '@/components/ui';
import { Stack } from "expo-router";
import { AuthProvider, useAuth } from '@/lib/auth';

function Routes() {
  useEffect(() => { prepareAlerts().catch(() => undefined); }, []);
  const { colors } = useTheme();
  const { session } = useAuth();
  return (
    <UnreadProvider key={session?.user.id} user={session?.user.id}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="index" />
        <Stack.Protected guard={!session}>
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="sign-up" />
        </Stack.Protected>
        <Stack.Protected guard={Boolean(session)}>
          <Stack.Screen name="home" />
          <Stack.Screen name="calendar" />
          <Stack.Screen name="messages" />
          <Stack.Screen name="settings" options={{ presentation: "modal" }} />
          <Stack.Screen name="create-team" />
          <Stack.Screen name="join-team" />
        </Stack.Protected>
      </Stack>
    </UnreadProvider>
  );
}

export default function RootLayout() {
  return <ThemeProvider><AuthProvider><Routes /></AuthProvider></ThemeProvider>;
}
