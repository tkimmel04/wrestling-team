import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { getSupabase } from './supabase';

const supported = Platform.OS !== 'web' && Constants.executionEnvironment !== 'storeClient';

export async function prepareAlerts() {
  if (!supported) return;
  const notifications = await import('expo-notifications');
  notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
    }),
  });
}

export async function setAlerts(enabled: boolean) {
  let token: string | null = null;
  if (enabled) {
    const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
    if (!supported || !projectId) throw new Error('Use an EAS-linked phone build for push notifications.');
    const api = await import('expo-notifications');
    if (Platform.OS === 'android') {
      await api.setNotificationChannelAsync('messages', {
        name: 'Messages', importance: api.AndroidImportance.HIGH,
      });
    }
    const permission = await api.requestPermissionsAsync();
    if (!permission.granted) throw new Error('Allow notifications for WrestleOff in phone settings.');
    token = (await api.getExpoPushTokenAsync({ projectId })).data;
  }
  const { error } = await getSupabase().rpc('set_chat_alerts', { p_token: token });
  if (error) throw new Error('Could not update alerts. Check the chat notifications migration.');
}
