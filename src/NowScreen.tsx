import { useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { cleanText, formatTime, groupByDay, suggestTags, type Entry } from './model';
import { useTheme } from './theme';
import { Button, Chip, Field } from './ui';

type Props = { entries: Entry[]; now: number; onAdd: (text: string) => void; onEdit: (e: Entry) => void };

export function NowScreen({ entries, now, onAdd, onEdit }: Props) {
  const c = useTheme();
  const [text, setText] = useState('');
  const suggestions = useMemo(() => suggestTags(entries, text, now), [entries, text, now]);
  const sections = useMemo(() => groupByDay(entries, now), [entries, now]);

  function add(value: string) {
    if (!cleanText(value)) return;
    onAdd(value);
    setText('');
  }

  return (
    <View style={s.screen}>
      <View style={s.inputRow}>
        <Field
          accessibilityLabel="Neuer Eintrag"
          placeholder="Was ist gerade?"
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => add(text)}
          submitBehavior="submit"
          returnKeyType="done"
          maxLength={200}
          style={s.input}
        />
        <Button label="+" kind="primary" onPress={() => add(text)} />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(e) => e.id}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={s.list}
        ListHeaderComponent={
          <View style={s.chips}>
            {suggestions.map((t) => (
              <Chip key={t.key} label={t.text} hint="Speichert diesen Eintrag sofort" onPress={() => add(t.text)} />
            ))}
          </View>
        }
        ListEmptyComponent={
          <Text style={[s.empty, { color: c.muted }]}>
            Schreib einfach etwas, zum Beispiel „good“, „schlecht“ oder „Schulter Training gemacht“.
            Datum und Uhrzeit werden automatisch gespeichert.
          </Text>
        }
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={[s.day, { color: c.muted }]}>{section.title}</Text>
        )}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Ändern oder löschen"
            onPress={() => onEdit(item)}
            style={({ pressed }) => [s.entry, { borderColor: c.line }, pressed && s.pressed]}>
            <Text style={[s.time, { color: c.muted }]}>{formatTime(item.at)}</Text>
            <Text style={[s.text, { color: c.ink }]}>{item.text}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  inputRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 12 },
  input: { flex: 1, minWidth: 0 },
  list: { paddingHorizontal: 16, paddingBottom: 80 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  empty: { fontSize: 16, lineHeight: 24, paddingVertical: 16 },
  day: { fontSize: 14, fontWeight: '600', paddingTop: 24, paddingBottom: 4 },
  entry: { flexDirection: 'row', gap: 16, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.6 },
  time: { fontSize: 16, lineHeight: 22, fontVariant: ['tabular-nums'] },
  text: { fontSize: 16, lineHeight: 22, flex: 1 },
});
