import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Field, Heading, Notice, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { getSupabase } from '@/lib/supabase';

export default function CreateTeam() {
  const { profile } = useAuth();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const { error: requestError } = await getSupabase().rpc('create_team', { p_name: name.trim() });
      if (requestError) setError(requestError.message);
      else router.replace('/home');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create team.'); }
    finally { setBusy(false); }
  }

  return <Screen>
    <Heading title="Create a team" subtitle="You'll get a code to share with your wrestlers and parents." />
    {profile?.role !== 'coach' ? <Notice error>Only a coach account can create a team.</Notice> : <>
      <Field label="Team name" placeholder="e.g. Central High Wrestling" value={name} onChangeText={setName} maxLength={100} />
      {error ? <Notice error>{error}</Notice> : null}
      <Button title={busy ? 'Creating…' : 'Create team'} disabled={busy || name.trim().length < 2} onPress={submit} />
    </>}
    <Button title="Back to teams" secondary onPress={() => router.replace('/home')} />
  </Screen>;
}
