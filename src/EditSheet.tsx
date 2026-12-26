import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cleanText, formatDate, formatTime, parseDateTime, type Entry } from './model';
import { useTheme } from './theme';
import { Button, Field } from './ui';

type Props = { entry: Entry; onSave: (e: Entry) => void; onDelete: (e: Entry) => void; onClose: () => void };

export function EditSheet({ entry, onSave, onDelete, onClose }: Props) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(entry.text);
  const [date, setDate] = useState(formatDate(entry.at));
  const [time, setTime] = useState(formatTime(entry.at));
  const [error, setError] = useState('');

  function save() {
    const unchanged = date === formatDate(entry.at) && time === formatTime(entry.at);
    const at = unchanged ? entry.at : parseDateTime(date, time);
    if (!cleanText(text)) setError('Bitte einen Text eingeben.');
    else if (at === null) setError('Datum als TT.MM.JJJJ und Uhrzeit als HH:MM eingeben.');
    else if (!unchanged && at > Date.now()) setError('Der Zeitpunkt liegt in der Zukunft.');
    else onSave({ ...entry, text: cleanText(text), at });
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <ScrollView
        style={{ backgroundColor: c.page }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
        <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>Eintrag ändern</Text>
        <Field accessibilityLabel="Text" value={text} onChangeText={setText} maxLength={200} />
        <View style={s.row}>
          <Field accessibilityLabel="Datum" placeholder="TT.MM.JJJJ" keyboardType="numbers-and-punctuation" value={date} onChangeText={setDate} style={s.date} />
          <Field accessibilityLabel="Uhrzeit" placeholder="HH:MM" keyboardType="numbers-and-punctuation" value={time} onChangeText={setTime} style={s.time} />
        </View>
        {!!error && <Text accessibilityRole="alert" style={{ color: c.danger, fontSize: 15 }}>{error}</Text>}
        <Button label="Speichern" kind="primary" onPress={save} />
        <View style={s.actions}>
          <Button label="Löschen" kind="danger" onPress={() => onDelete(entry)} />
          <Button label="Abbrechen" onPress={onClose} />
        </View>
      </ScrollView>
    </Modal>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, gap: 16, width: '100%', maxWidth: 640, alignSelf: 'center' },
  title: { fontSize: 22, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8 },
  date: { flex: 3, minWidth: 0 },
  time: { flex: 2, minWidth: 0 },
  actions: { flexDirection: 'row', justifyContent: 'space-between' },
});
