import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ColumnChart } from './ColumnChart';
import { buildReport, type Entry, type Range, type Tag } from './model';
import { useTheme } from './theme';
import { Card, Chip, Field } from './ui';

const RANGES: [Range, string][] = [
  ['7d', '7 Tage'], ['30d', '30 Tage'], ['12w', '12 Wochen'], ['12m', '12 Monate'], ['all', 'Alles'],
];
const MAX_TAGS = 20;

export function ReportScreen({ entries, now }: { entries: Entry[]; now: number }) {
  const c = useTheme();
  const [range, setRange] = useState<Range>('30d');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<Tag | null>(null);
  const report = useMemo(
    () => buildReport(entries, range, { query, tag: tag?.key ?? null }, now),
    [entries, range, query, tag, now],
  );
  const { buckets, hours, tags, total, activeDays } = report;
  const hourColumns = hours.map((count, h) => ({ label: String(h), title: `${h}–${h + 1} Uhr`, count }));
  const step = Math.ceil(buckets.length / 7);

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      <View style={s.chips}>
        {RANGES.map(([key, label]) => (
          <Chip key={key} label={label} selected={key === range} onPress={() => setRange(key)} />
        ))}
      </View>
      {tag ? (
        <View style={s.chips}>
          <Chip label={`${tag.text}  ✕`} selected hint="Filter entfernen" onPress={() => setTag(null)} />
        </View>
      ) : (
        <Field accessibilityLabel="Texte filtern" placeholder="Filtern, z. B. Schulter" value={query} onChangeText={setQuery} autoCorrect={false} />
      )}

      <View style={s.figures}>
        <Figure value={total} label={total === 1 ? 'Eintrag' : 'Einträge'} />
        <Figure value={activeDays} label={activeDays === 1 ? 'Tag mit Eintrag' : 'Tage mit Eintrag'} />
      </View>

      {total === 0 ? (
        <Text style={[s.empty, { color: c.muted }]}>Keine Einträge für diese Auswahl.</Text>
      ) : (
        <>
          <ColumnChart
            key={range}
            title="Datum"
            columns={buckets}
            showLabel={(i) => (buckets.length - 1 - i) % step === 0}
          />
          <ColumnChart title="Uhrzeit" columns={hourColumns} showLabel={(i) => i % 6 === 0} />
          <Card title="Häufigste Tags" detail={tags.length > MAX_TAGS ? `${MAX_TAGS} von ${tags.length}` : undefined}>
            {tags.slice(0, MAX_TAGS).map((t) => (
              <Pressable
                key={t.key}
                accessibilityRole="button"
                accessibilityLabel={`${t.text}: ${t.count}`}
                accessibilityHint="Nur diesen Tag auswerten"
                onPress={() => setTag(t)}
                style={({ pressed }) => [s.tag, pressed && s.pressed]}>
                <View style={s.tagHead}>
                  <Text numberOfLines={2} style={[s.tagText, { color: c.ink }]}>{t.text}</Text>
                  <Text style={[s.count, { color: c.ink }]}>{t.count}</Text>
                </View>
                <View style={[s.bar, { width: `${(t.count / tags[0].count) * 100}%`, backgroundColor: c.bar }]} />
              </Pressable>
            ))}
          </Card>
        </>
      )}
    </ScrollView>
  );
}

function Figure({ value, label }: { value: number; label: string }) {
  const c = useTheme();
  return (
    <View style={s.figure}>
      <Text style={[s.figureValue, { color: c.ink }]}>{value}</Text>
      <Text style={{ color: c.muted, fontSize: 15 }}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingBottom: 80, gap: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  figures: { flexDirection: 'row' },
  figure: { flex: 1 },
  figureValue: { fontSize: 36, fontWeight: '700' },
  empty: { fontSize: 16 },
  tag: { gap: 6, paddingVertical: 6 },
  tagHead: { flexDirection: 'row', gap: 12 },
  tagText: { flex: 1, fontSize: 16 },
  count: { fontSize: 16, fontVariant: ['tabular-nums'] },
  bar: { height: 8, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  pressed: { opacity: 0.6 },
});
