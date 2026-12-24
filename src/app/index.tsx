import { Redirect } from 'expo-router';
import { ActivityIndicator, Text, View } from 'react-native';

import { Heading, Screen, useTheme } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { isConfigured } from '@/lib/supabase';

export default function Index() {
  const { uiStyles } = useTheme();
  const { session, loading } = useAuth();
  if (!isConfigured) {
    return <Screen><Heading title="Welcome" subtitle="Your team starts here." /><View style={uiStyles.card}><Text style={uiStyles.cardTitle}>Connect the backend</Text><Text style={uiStyles.small}>Create a Supabase project, run supabase/schema.sql, and fill in .env. The README has the setup steps.</Text></View></Screen>;
  }
  if (loading) return <Screen><ActivityIndicator /></Screen>;
  return <Redirect href={session ? '/home' : '/sign-in'} />;
}
