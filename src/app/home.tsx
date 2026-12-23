import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { Button, Heading, Notice, Screen, uiStyles } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { getSupabase } from '@/lib/supabase';

type Team = { id: string; name: string; invite_code: string; owner_id: string };

export default function Home() {
  const { session, profile, profileError } = useAuth();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!session) return;
    let active = true;
    getSupabase().from('teams').select('id, name, invite_code, owner_id').order('created_at')
      .then(({ data, error: queryError }) => {
        if (!active) return;
        setTeams((data ?? []) as Team[]);
        setError(queryError?.message ?? '');
        setLoading(false);
      });
    return () => { active = false; };
  }, [session]);

  async function signOut() {
    const { error: signOutError } = await getSupabase().auth.signOut();
    if (signOutError) setError(signOutError.message);
  }

  return <Screen>
    <Heading title={profile ? `Hi, ${profile.display_name}` : 'Your teams'} subtitle="A home for your wrestling season." />
    {profileError ? <Notice error>Account profile: {profileError}</Notice> : null}
    {error ? <Notice error>{error}</Notice> : null}
    {loading ? <ActivityIndicator /> : teams.length ? teams.map((team) => <View key={team.id} style={uiStyles.card}>
      <Text style={uiStyles.cardTitle}>{team.name}</Text>
      <Text style={uiStyles.small}>Your role: {profile?.role ?? 'member'}</Text>
      {team.owner_id === session?.user.id ? <Text style={uiStyles.small}>Invite code: {team.invite_code}</Text> : null}
    </View>) : <View style={uiStyles.card}><Text style={uiStyles.cardTitle}>No teams yet</Text><Text style={uiStyles.small}>Create a team or join one with a code from your coach.</Text></View>}
    {profile?.role === 'coach' ? <Button title="Create a team" onPress={() => router.push('/create-team')} /> : null}
    <Button title="Join a team" secondary onPress={() => router.push('/join-team')} />
    <Button title="Sign out" secondary onPress={signOut} />
  </Screen>;
}
