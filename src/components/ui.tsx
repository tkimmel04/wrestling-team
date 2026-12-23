import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';

export const colors = { ink: '#192734', muted: '#617383', blue: '#1766a3', line: '#d8e0e7', bg: '#f6f8fa', white: '#ffffff' };

export function Screen({ children }: { children: ReactNode }) {
  return <SafeAreaView style={styles.safe}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{children}</ScrollView></SafeAreaView>;
}

export function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  return <View style={styles.heading}><Text style={styles.title}>{title}</Text>{subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}</View>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput style={styles.input} placeholderTextColor="#84929f" {...props} /></View>;
}

export function Button({ title, onPress, disabled, secondary = false }: { title: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}><Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text></Pressable>;
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <Text style={[styles.notice, error && styles.error]}>{children}</Text>;
}

export const uiStyles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 14, padding: 18, borderWidth: 1, borderColor: colors.line, marginBottom: 12 },
  cardTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
  small: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 6 },
  gap: { height: 14 },
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 22, paddingBottom: 48, flexGrow: 1 },
  heading: { marginBottom: 26, marginTop: 20 },
  title: { fontSize: 29, fontWeight: '800', color: colors.ink },
  subtitle: { color: colors.muted, fontSize: 16, lineHeight: 23, marginTop: 8 },
  field: { marginBottom: 16 },
  label: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: 7 },
  input: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: colors.ink, fontSize: 16 },
  button: { backgroundColor: colors.blue, borderRadius: 11, padding: 15, alignItems: 'center', marginTop: 10 },
  secondary: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.white, fontSize: 16, fontWeight: '700' },
  secondaryText: { color: colors.ink },
  notice: { color: colors.muted, fontSize: 14, lineHeight: 20, marginVertical: 12 },
  error: { color: '#b53030' },
});
