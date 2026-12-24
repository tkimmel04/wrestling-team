import { useUnread } from '@/lib/unread';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';

const light = { ink: '#0A1528', muted: '#50617A', blue: '#1058CB', accent: '#1058CB', line: '#D4E0EF', bg: '#FFFFFF', surface: '#F5F9FF', error: '#AF2020' };
const dark = { ink: '#F6F9FF', muted: '#A6B4CA', blue: '#175DD2', accent: '#69ACFF', line: '#253044', bg: '#030406', surface: '#10141C', error: '#FF9494' };
const Mode = createContext({ darkMode: false, toggle: () => {}, failed: false });
const key = 'wrestleoff.mode';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [choice, setChoice] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(key).then(value => setChoice(current => current ?? value)).catch(() => setFailed(true));
  }, []);
  const darkMode = (choice ?? system) === 'dark';
  function toggle() {
    const next = darkMode ? 'light' : 'dark';
    setChoice(next);
    setFailed(false);
    AsyncStorage.setItem(key, next).catch(() => setFailed(true));
  }
  return <Mode.Provider value={{ darkMode, toggle, failed }}>
    <StatusBar style={darkMode ? 'light' : 'dark'} />
    {children}
  </Mode.Provider>;
}

export function useTheme() {
  const mode = useContext(Mode);
  return { ...mode, ...(mode.darkMode ? night : day) };
}

export function Screen({ children, tab, fixed }: { fixed?: boolean; children: ReactNode; tab?: 'Home' | 'Calendar' | 'Teams' | 'Messages' }) {
  const { styles, colors } = useTheme();
  const unread = useUnread().counts.reduce((sum, item) => sum + Number(item.total), 0);
  const [open, setOpen] = useState(false);
  return <SafeAreaView style={styles.safe}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 8 }}>
      <Text style={styles.brand}>Wrestle<Text style={styles.accent}>Off</Text></Text>
      {tab && <Pressable accessibilityRole="button" accessibilityLabel="Menu" accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)} style={{ padding: 12, gap: 5 }}>
        {[1, 2, 3].map(i => <View key={i} style={{ width: 23, height: 2, backgroundColor: colors.ink }} />)}
      </Pressable>}
    </View>
    {open && <View style={{ paddingHorizontal: 22 }}>
      <Button title="Settings" secondary onPress={() => { setOpen(false); router.push('./settings'); }} />
      <Button title="Create a team" secondary onPress={() => { setOpen(false); router.push('/create-team'); }} />
      <Button title="Join a team" secondary onPress={() => { setOpen(false); router.push('/join-team'); }} />
    </View>}
    {fixed ? children : <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>}
    {tab && <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: colors.line, paddingVertical: 6 }}>
      {(['Home', 'Calendar', 'Messages'] as const).map(name => {
        const active = tab === name;
        const tint = active ? '#fff' : colors.muted;
        return <Pressable key={name} accessibilityRole="tab" accessibilityLabel={name === 'Messages' ? name + ', ' + unread + ' unread' : name} accessibilityState={{ selected: active }}
          onPress={() => {
            setOpen(false);
            if (!active) router.replace(name === 'Home' ? '/home' : name === 'Calendar' ? './calendar' : './messages');
          }} style={{ flex: 1, alignItems: 'center', gap: 3 }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center',
            backgroundColor: active ? colors.blue : colors.surface }}>
            {name === 'Messages' ? <View style={{ width: 21, height: 17, borderRadius: 7, borderWidth: 2, borderColor: tint, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 10, height: 2, backgroundColor: tint }} />
              <View style={{ position: 'absolute', bottom: -5, left: 2, width: 2, height: 5, backgroundColor: tint }} />
            </View> : name === 'Home' ? <View>
              <View style={{ width: 15, height: 15, borderTopWidth: 2, borderLeftWidth: 2, borderColor: tint, transform: [{ rotate: '45deg' }] }} />
              <View style={{ marginTop: -9, height: 10, borderWidth: 2, borderTopWidth: 0, borderColor: tint }} />
            </View> : <View style={{ width: 19, height: 18, borderRadius: 4, borderWidth: 2, borderColor: tint }}>
              <View style={{ marginTop: 3, height: 2, backgroundColor: tint }} />
            </View>}
            {name === 'Messages' && unread > 0 && <View style={{ position: 'absolute', right: -9, top: -4, borderRadius: 14, backgroundColor: '#B92442', paddingHorizontal: 6, paddingVertical: 2 }}>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{unread > 99 ? '99+' : unread}</Text>
            </View>}
          </View>
          <Text style={{ color: active ? colors.accent : colors.muted, fontWeight: '700', fontSize: 12 }}>{name}</Text>
        </Pressable>;
      })}
    </View>}
  </SafeAreaView>;
}

export function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  const { styles } = useTheme();
  return <View style={styles.heading}><Text style={styles.title}>{title}</Text>{subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}</View>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const { styles } = useTheme();
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput style={styles.input} placeholderTextColor={styles.subtitle.color} {...props} /></View>;
}

export function Button({ title, onPress, disabled, secondary = false }: { title: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  const { styles } = useTheme();
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}><Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text></Pressable>;
}

export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  const { styles } = useTheme();
  return <Text style={[styles.notice, error && styles.error]}>{children}</Text>;
}

function buildTheme(colors: typeof light) {
  const uiStyles = StyleSheet.create({
    card: { backgroundColor: colors.surface, borderRadius: 14, padding: 18, borderWidth: 1, borderColor: colors.line, marginBottom: 12 },
    cardTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
    small: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 6 },
    gap: { height: 14 },
  });

  const styles = StyleSheet.create({
    brand: { color: colors.ink, fontSize: 24, fontWeight: '900', fontStyle: 'italic', letterSpacing: -1 },
    accent: { color: colors.accent },
    safe: { flex: 1, backgroundColor: colors.bg },
    content: { padding: 22, paddingBottom: 48, flexGrow: 1 },
    heading: { marginBottom: 26, marginTop: 20 },
    title: { fontSize: 29, fontWeight: '800', color: colors.ink },
    subtitle: { color: colors.muted, fontSize: 16, lineHeight: 23, marginTop: 8 },
    field: { marginBottom: 16 },
    label: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: 7 },
    input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: colors.ink, fontSize: 16 },
    button: { backgroundColor: colors.blue, borderRadius: 11, padding: 15, alignItems: 'center', marginTop: 10 },
    secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
    disabled: { opacity: 0.5 },
    buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
    secondaryText: { color: colors.ink },
    notice: { color: colors.muted, fontSize: 14, lineHeight: 20, marginVertical: 12 },
    error: { color: colors.error },
  });
  return { styles, colors, uiStyles };
}
const day = buildTheme(light);
const night = buildTheme(dark);
