import { TeamLogo } from '@/components/team-logo';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { Button, Heading, Notice, Screen, useTheme } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { getSupabase } from '@/lib/supabase';

type Team = { id: string; name: string; invite_code: string | null; role: 'admin' | 'wrestler' | 'member' };

export default function Home() {
  const { session, profile, profileError } = useAuth();
  const { uiStyles, colors } = useTheme();
  const [logos, setLogos] = useState<Record<string, string>>({});
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!session) return;
    let active = true;
    const client = getSupabase();
    Promise.all([client.rpc('my_teams'), client.from('team_logos').select('team_id,png')])
      .then(([{ data, error: queryError }, images]) => {
        if (!active) return;
        setLogos(Object.fromEntries((images.data ?? []).map(row => [row.team_id, row.png])));
        setTeams((data ?? []) as Team[]);
        setError(queryError?.message ?? (images.error ? 'Team logos are unavailable.' : ''));
        setLoading(false);
      });
    return () => { active = false; };
  }, [session]);

  async function signOut() {
    const { error: signOutError } = await getSupabase().auth.signOut();
    if (signOutError) setError(signOutError.message);
  }

  return <Screen tab="Home">
    <Heading title={profile ? `Hi, ${profile.display_name}` : 'Your teams'} subtitle="A home for your wrestling season." />
    {profileError ? <Notice error>Account profile: {profileError}</Notice> : null}
    {error ? <Notice error>{error}</Notice> : null}
    {loading ? <ActivityIndicator color={colors.accent} /> : teams.length ? teams.map((team) => <View key={team.id} style={uiStyles.card}>
      <TeamLogo id={team.id} name={team.name} admin={team.role === 'admin'} png={logos[team.id]} />
      <Text style={uiStyles.cardTitle}>{team.name}</Text>
      <Text style={uiStyles.small}>Your role: {team.role === 'admin' ? 'Coach/Admin' : team.role === 'wrestler' ? 'Wrestler' : 'Member'}</Text>
      {team.role === 'admin' && team.invite_code ? <Text style={uiStyles.small}>Invite code: {team.invite_code}</Text> : null}
      <Button title="Team calendar" secondary onPress={() => router.replace({ pathname: './calendar', params: { team: team.id } })} />
    </View>) : <View style={uiStyles.card}><Text style={uiStyles.cardTitle}>No teams yet</Text><Text style={uiStyles.small}>Create a team or join one with a code from your coach.</Text></View>}
    <Button title="Create a team" onPress={() => router.push('/create-team')} />
    <Button title="Join a team" secondary onPress={() => router.push('/join-team')} />
    <Button title="Sign out" secondary onPress={signOut} />
  </Screen>;
}
