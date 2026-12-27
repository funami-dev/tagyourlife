import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { errorMessage } from './api';
import { store, useStoreState } from './appStore';
import { createBackup, readBackup } from './backup';
import { openFile, saveFile } from './files';
import { useTheme } from './theme';
import { Button, Card, ErrorText } from './ui';

const count = (n: number) => (n === 1 ? '1 Eintrag' : `${n} Einträge`);

export function BackupCard() {
  const c = useTheme();
  const { entries } = useStoreState();
  const [result, setResult] = useState('');
  const [error, setError] = useState('');

  const start = (action: () => Promise<void>) => {
    setResult('');
    setError('');
    // No busy state: some browsers never report that a file dialog was cancelled.
    action().catch((e) => setError(errorMessage(e)));
  };

  return (
    <Card title="Sicherung" detail={count(entries.length)}>
      <Text style={[s.text, { color: c.muted }]}>
        Speichert alle Einträge in einer Datei. Beim Einlesen kommen fehlende Einträge dazu, vorhandene bleiben unverändert.
      </Text>
      <ErrorText>{error}</ErrorText>
      {!!result && <Text accessibilityRole="alert" style={[s.text, { color: c.ink }]}>{result}</Text>}
      {entries.length > 0 && (
        <Button label="Sicherung speichern" kind="primary" onPress={() => start(async () => {
          const { name, content } = createBackup(entries, Date.now());
          if (await saveFile(name, content)) setResult(`${count(entries.length)} gesichert.`);
        })} />
      )}
      <Button label="Sicherung einlesen" onPress={() => start(async () => {
        const content = await openFile();
        if (content === null) return;
        const backup = readBackup(content);
        if (!backup) return setError('Das ist keine gültige Sicherung. Es wurde nichts eingelesen.');
        const added = store.importEntries(backup);
        setResult(added === 0 ? 'Alle Einträge waren schon da.' : `${count(added)} hinzugefügt.`);
      })} />
    </Card>
  );
}

const s = StyleSheet.create({ text: { fontSize: 15, lineHeight: 21 } });
