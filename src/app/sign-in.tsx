import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Field, Heading, Notice, Screen } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const { error: authError } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password });
      if (authError) setError(authError.message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign in.');
    } finally { setBusy(false); }
  }

  return <Screen>
    <Heading title="Welcome back" subtitle="Sign in to see your wrestling teams." />
    <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
    <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
    {error ? <Notice error>{error}</Notice> : null}
    <Button title={busy ? 'Signing in…' : 'Sign in'} disabled={busy || !email.trim() || !password} onPress={submit} />
    <Button title="New here? Create an account" secondary onPress={() => router.push('/sign-up')} />
  </Screen>;
}
