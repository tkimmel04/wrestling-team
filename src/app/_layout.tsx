import { Stack } from "expo-router";
import { AuthProvider, useAuth } from '@/lib/auth';

function Routes() {
  const { session } = useAuth();
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="sign-up" />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(session)}>
        <Stack.Screen name="home" />
        <Stack.Screen name="create-team" />
        <Stack.Screen name="join-team" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return <AuthProvider><Routes /></AuthProvider>;
}
