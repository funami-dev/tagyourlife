import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { niceMax } from './model';
import { useTheme } from './theme';
import { Card } from './ui';

const HEIGHT = 130;
export type Column = { label: string; title: string; count: number };

/** Columns from one baseline. Tapping (or hovering) a column shows its value in the header. */
export function ColumnChart(props: { title: string; columns: Column[]; showLabel: (i: number) => boolean }) {
  const c = useTheme();
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...props.columns.map((x) => x.count)));
  const picked = active === null ? undefined : props.columns[active];

  return (
    <Card title={props.title} detail={picked && `${picked.title}: ${picked.count}`}>
      <View style={s.row}>
        <View style={s.axis}>
          {[max, max / 2, 0].map((tick) => (
            <Text key={tick} style={[s.tick, { color: c.muted, top: HEIGHT * (1 - tick / max) - 8 }]}>{tick}</Text>
          ))}
        </View>
        <View style={s.plot}>
          {[0, 0.5, 1].map((y) => (
            <View key={y} style={[s.grid, { top: HEIGHT * y, backgroundColor: y === 1 ? c.axis : c.line }]} />
          ))}
          {props.columns.map((column, i) => (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={`${column.title}: ${column.count}`}
              // On the web, hover has already selected the column; toggling would clear it.
              onPress={() => setActive(i === active && Platform.OS !== 'web' ? null : i)}
              onHoverIn={() => setActive(i)}
              onHoverOut={() => setActive(null)}
              style={s.slot}>
              <View style={s.band}>
                <View
                  style={[
                    s.column,
                    {
                      height: (column.count / max) * HEIGHT,
                      backgroundColor: c.bar,
                      opacity: active === null || active === i ? 1 : 0.4,
                    },
                  ]}
                />
              </View>
              {props.showLabel(i) && (
                <View pointerEvents="none" style={s.label}>
                  <Text numberOfLines={1} style={[s.labelText, { color: c.muted }]}>{column.label}</Text>
                </View>
              )}
            </Pressable>
          ))}
        </View>
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', height: HEIGHT + 32, paddingTop: 8 },
  axis: { width: 34 },
  tick: { position: 'absolute', right: 8, fontSize: 12, lineHeight: 16 },
  plot: { flex: 1, flexDirection: 'row', height: HEIGHT },
  grid: { position: 'absolute', left: 0, right: 0, height: 1 },
  slot: { flex: 1, height: HEIGHT + 24 },
  band: { height: HEIGHT, justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 1 },
  column: { width: '80%', maxWidth: 24, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  label: { position: 'absolute', top: HEIGHT + 6, left: -30, right: -30, alignItems: 'center' },
  labelText: { fontSize: 12 },
});
