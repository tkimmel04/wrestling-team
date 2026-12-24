import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { getSupabase } from '@/lib/supabase';
import { Notice, useTheme } from './ui';

type Props = { id: string; name: string; admin: boolean; png?: string };

export function TeamLogo({ id, name, admin, png }: Props) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const logo = saved || png;

  async function choose() {
    setBusy(true);
    setError('');
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (result.canceled) return;
      const { uri, width, height } = result.assets[0];
      const context = ImageManipulator.manipulate(uri);
      if (Math.max(width, height) > 192 || !width || !height) {
        context.resize(width >= height ? { width: 192 } : { height: 192 });
      }
      const image = await context.renderAsync();
      const { base64 } = await image.saveAsync({ format: SaveFormat.PNG, base64: true });
      if (!base64 || base64.length > 262144) {
        setError('Try a smaller image.');
        return;
      }
      const { error: uploadError } = await getSupabase().from('team_logos')
        .upsert({ team_id: id, png: base64 });
      if (uploadError) setError('Could not save the logo. Check your connection and team permissions.');
      else setSaved(base64);
    } catch {
      setError('Could not load this image. Try a JPEG or PNG.');
    } finally {
      setBusy(false);
    }
  }

  if (!admin && !logo) return null;
  return <View style={{ marginBottom: 12 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      {logo && <Image accessibilityLabel={name + ' logo'} resizeMode="contain"
        style={{ width: 64, height: 64, borderRadius: 10 }}
        source={{ uri: 'data:image/png;base64,' + logo }} />}
      {admin && <Pressable accessibilityRole="button" accessibilityLabel={'Choose logo for ' + name}
        disabled={busy} onPress={choose} style={{ paddingVertical: 13, flexShrink: 1 }}>
        <Text style={{ color: colors.accent, fontWeight: '700' }}>
          {busy ? 'Saving?' : logo ? 'Change logo' : '+ Add team logo'}
        </Text>
      </Pressable>}
    </View>
    {error && <Notice error>{error}</Notice>}
  </View>;
}
