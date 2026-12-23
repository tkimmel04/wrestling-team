import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, colors, Field, Heading, Notice, Screen } from '@/components/ui';
import type { Role } from '@/lib/auth';
import { getSupabase } from '@/lib/supabase';

const roles: Role[] = ['coach', 'wrestler', 'parent'];

export default function SignUp() {
  const [role, setRole] = useState<Role>('coach');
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
        options: { data: { display_name: name.trim(), role } },
      });
      if (authError) setError(authError.message);
      else if (!data.session) setMessage('Check your email for a confirmation link, then sign in.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create your account.');
    } finally { setBusy(false); }
  }

  return <Screen>
    <Heading title="Create an account" subtitle="Choose how you'll use your team space." />
    <Text style={styles.label}>I am a…</Text>
    <View style={styles.roles}>{roles.map((option) => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: role === option }} onPress={() => setRole(option)} style={[styles.role, role === option && styles.selected]}><Text style={[styles.roleText, role === option && styles.selectedText]}>{option[0].toUpperCase() + option.slice(1)}</Text></Pressable>)}</View>
    <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" />
    <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
    <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: isAtLeast13 }} onPress={() => setIsAtLeast13(!isAtLeast13)} style={styles.ageRow}>
      <Text style={styles.ageCheck}>{isAtLeast13 ? '☑' : '□'}</Text>
      <Text style={styles.ageText}>I am at least 13 years old.</Text>
    </Pressable>
    <Notice>Accounts for younger wrestlers need a parent-managed enrollment flow, which is still to come.</Notice>
    {error ? <Notice error>{error}</Notice> : null}
    {message ? <Notice>{message}</Notice> : null}
    <Button title={busy ? 'Creating account…' : 'Create account'} disabled={busy || !name.trim() || !email.trim() || password.length < 8 || !isAtLeast13 || Boolean(message)} onPress={submit} />
    <Button title="Already have an account? Sign in" secondary onPress={() => router.push('/sign-in')} />
  </Screen>;
}

const styles = StyleSheet.create({
  label: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: 8 },
  roles: { flexDirection: 'row', gap: 8, marginBottom: 22 },
  role: { flex: 1, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  selected: { backgroundColor: colors.blue, borderColor: colors.blue },
  roleText: { color: colors.ink, fontWeight: '700' },
  selectedText: { color: colors.white },
  ageRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  ageCheck: { fontSize: 23, color: colors.blue, marginRight: 10 },
  ageText: { color: colors.ink, fontSize: 15 },
});
