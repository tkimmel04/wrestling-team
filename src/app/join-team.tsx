import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Field, Heading, Notice, Screen } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';

export default function JoinTeam() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const { error: requestError } = await getSupabase().rpc('join_team', { p_code: code.trim() });
      if (requestError) setError(requestError.message);
      else router.replace('/home');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not join team.'); }
    finally { setBusy(false); }
  }

  return <Screen tab="Teams">
    <Heading title="Join a team" subtitle="Enter your coach's invite code to join as a wrestler." />
    <Field label="Invite code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={16} />
    {error ? <Notice error>{error}</Notice> : null}
    <Button title={busy ? 'Joining…' : 'Join team'} disabled={busy || code.trim().length !== 16} onPress={submit} />
    <Button title="Back to teams" secondary onPress={() => router.replace('/home')} />
  </Screen>;
}
