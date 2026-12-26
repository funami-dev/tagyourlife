import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from './theme';

export function Chip(props: { label: string; selected?: boolean; hint?: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!props.selected }}
      accessibilityHint={props.hint}
      onPress={props.onPress}
      hitSlop={4}
      style={({ pressed }) => [
        s.chip,
        { backgroundColor: props.selected ? c.accent : c.surface, borderColor: props.selected ? c.accent : c.axis },
        pressed && s.pressed,
      ]}>
      <Text numberOfLines={1} style={[s.chipText, { color: props.selected ? '#ffffff' : c.ink }]}>
        {props.label}
      </Text>
    </Pressable>
  );
}

export function Button(props: { label: string; kind?: 'primary' | 'plain' | 'danger'; busy?: boolean; onPress: () => void }) {
  const c = useTheme();
  const primary = props.kind === 'primary';
  const color = primary ? '#ffffff' : props.kind === 'danger' ? c.danger : c.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: props.busy, disabled: props.busy }}
      disabled={props.busy}
      onPress={props.onPress}
      style={({ pressed }) => [s.button, primary && { backgroundColor: c.accent }, (pressed || props.busy) && s.pressed]}>
      <Text style={[s.buttonText, { color }]}>{props.label}</Text>
    </Pressable>
  );
}

export function Field({ style, ...props }: TextInputProps) {
  const c = useTheme();
  return (
    <TextInput
      placeholderTextColor={c.muted}
      {...props}
      style={[s.field, { color: c.ink, backgroundColor: c.surface, borderColor: c.axis }, style]}
    />
  );
}

export function ErrorText({ children }: { children: string }) {
  const c = useTheme();
  if (!children) return null;
  return <Text accessibilityRole="alert" style={{ color: c.danger, fontSize: 15, lineHeight: 21 }}>{children}</Text>;
}

export function Card(props: { title: string; detail?: string; children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
      <View style={s.cardHead}>
        <Text accessibilityRole="header" style={[s.cardTitle, { color: c.ink }]}>{props.title}</Text>
        {props.detail && <Text style={{ color: c.muted }}>{props.detail}</Text>}
      </View>
      {props.children}
    </View>
  );
}

const s = StyleSheet.create({
  chip: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, minHeight: 40, justifyContent: 'center', maxWidth: '100%' },
  chipText: { fontSize: 15 },
  pressed: { opacity: 0.6 },
  button: { minHeight: 44, minWidth: 44, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '600' },
  field: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, minHeight: 48, fontSize: 17 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  cardTitle: { fontSize: 16, fontWeight: '600' },
});
