import * as Picker from 'expo-document-picker';
import { Linking } from 'react-native';
import { getSupabase } from './supabase';

const formats: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf', txt: 'text/plain',
  mp4: 'video/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/mp4',
};
const limit = 10 * 1024 * 1024;

export async function pickAttachment() {
  const result = await Picker.getDocumentAsync({ copyToCacheDirectory: true, base64: false });
  if (result.canceled) return;
  const asset = result.assets[0];
  const ext = asset.name.split('.').pop()?.toLowerCase() ?? '';
  if (!Object.hasOwn(formats, ext)) throw new Error('Choose an image, PDF, TXT, MP4, MOV, MP3 or M4A file.');
  if ((asset.size ?? 0) > limit) throw new Error('Choose a file up to 10 MB.');
  return { asset, ext };
}

export type Attachment = NonNullable<Awaited<ReturnType<typeof pickAttachment>>>;

export async function uploadAttachment(room: string, user: string, { asset, ext }: Attachment) {
  const file = asset.file ?? new (await import('expo-file-system')).File(asset.uri);
  if (!file.size || file.size > limit) throw new Error('Choose a nonempty file up to 10 MB.');
  const path = room + '/' + user + '/' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.' + ext;
  const result = await getSupabase().storage.from('chat-files').upload(path, await file.arrayBuffer(), {
    contentType: formats[ext],
  });
  if (result.error) throw new Error('Upload failed. Check the file type and your connection.');
  return path;
}

export async function openAttachment(path: string) {
  const result = await getSupabase().storage.from('chat-files').createSignedUrl(path, 60, { download: true });
  if (result.error) throw new Error('File unavailable.');
  await Linking.openURL(result.data.signedUrl);
}
