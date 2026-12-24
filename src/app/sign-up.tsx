import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { Button, useTheme, Field, Heading, Notice, Screen } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';

export default function SignUp() {
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isAtLeast13, setIsAtLeast13] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { data, error: authError } = await getSupabase().auth.signUp({
        email: email.trim(), password,
        options: { data: { display_name: name.trim() } },
      });
      if (authError) setError(authError.message);
      else if (!data.session) setMessage('Check your email for a confirmation link, then sign in.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create your account.');
    } finally { setBusy(false); }
  }

  return <Screen>
    <Heading title="Create an account" subtitle="Create or join a team after signing up." />
    <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" />
    <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
    <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: isAtLeast13 }} onPress={() => setIsAtLeast13(!isAtLeast13)} style={styles.ageRow}>
      <Text style={[styles.ageCheck, { color: colors.accent }]}>{isAtLeast13 ? '☑' : '□'}</Text>
      <Text style={[styles.ageText, { color: colors.ink }]}>I am at least 13 years old.</Text>
    </Pressable>
    <Notice>Accounts for younger wrestlers need a parent-managed enrollment flow, which is still to come.</Notice>
    {error ? <Notice error>{error}</Notice> : null}
    {message ? <Notice>{message}</Notice> : null}
    <Button title={busy ? 'Creating account…' : 'Create account'} disabled={busy || !name.trim() || !email.trim() || password.length < 8 || !isAtLeast13 || Boolean(message)} onPress={submit} />
    <Button title="Already have an account? Sign in" secondary onPress={() => router.push('/sign-in')} />
  </Screen>;
}

const styles = StyleSheet.create({
  ageRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  ageCheck: { fontSize: 23, marginRight: 10 },
  ageText: { fontSize: 15 },
});
