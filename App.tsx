import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AccountScreen } from './src/AccountScreen';
import { hasServer, store, useStoreState } from './src/appStore';
import { EditSheet } from './src/EditSheet';
import type { Entry } from './src/model';
import { NowScreen } from './src/NowScreen';
import { ReportScreen } from './src/ReportScreen';
import { useTheme } from './src/theme';

type Notice = { message: string; undo: () => void };

type Tab = 'now' | 'report' | 'account';
const TABS: [Tab, string][] = [['now', 'Jetzt'], ['report', 'Report']];
if (hasServer) TABS.push(['account', 'Konto']);

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
      <StatusBar style="auto" />
    </SafeAreaProvider>
  );
}

function Main() {
  const c = useTheme();
  const { entries, status, saveFailed, account } = useStoreState();
  const now = useNow();
  const [tab, setTab] = useState<Tab>('now');
  const [editing, setEditing] = useState<Entry | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  // Undo must not carry an entry over into another account.
  const accountId = account?.id;
  useEffect(() => setNotice(null), [accountId]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  function add(text: string) {
    const entry = store.add(text);
    setNotice({ message: `„${entry.text}“ gespeichert`, undo: () => store.remove(entry) });
  }
  function save(entry: Entry) {
    store.put(entry);
    setEditing(null);
    setNotice(null);
  }
  function remove(entry: Entry) {
    store.remove(entry);
    setEditing(null);
    setNotice({ message: `„${entry.text}“ gelöscht`, undo: () => store.put(entry) });
  }

  return (
    <SafeAreaView style={[s.page, { backgroundColor: c.page }]}>
      <View style={s.column}>
        <View style={s.tabs} accessibilityRole="tablist">
          {TABS.map(([key, label]) => (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === key }}
              onPress={() => setTab(key)}
              style={[s.tab, { borderColor: tab === key ? c.bar : 'transparent' }]}>
              <Text style={[s.tabText, { color: tab === key ? c.ink : c.muted }]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {saveFailed && (
          <Pressable accessibilityRole="button" onPress={() => void store.save()} style={s.error}>
            <Text style={{ color: c.danger, fontSize: 15 }}>Speichern fehlgeschlagen. Tippen, um es erneut zu versuchen.</Text>
          </Pressable>
        )}
        {status === 'failed' && (
          <Text style={[s.error, { color: c.danger, fontSize: 15 }]}>
            Die gespeicherten Einträge konnten nicht gelesen werden. Es wurde nichts verändert. Bitte starte die App neu.
          </Text>
        )}
        {status === 'ready' &&
          (tab === 'now' ? (
            <NowScreen entries={entries} now={now} onAdd={add} onEdit={setEditing} />
          ) : tab === 'account' ? (
            <AccountScreen />
          ) : (
            <ReportScreen entries={entries} now={now} />
          ))}

        {notice && (
          <View style={[s.notice, { backgroundColor: c.ink }]} accessibilityLiveRegion="polite">
            <Text numberOfLines={1} style={[s.noticeText, { color: c.page }]}>{notice.message}</Text>
            <Pressable
              accessibilityRole="button"
              hitSlop={12}
              onPress={() => {
                notice.undo();
                setNotice(null);
              }}>
              <Text style={[s.undo, { color: c.page }]}>Rückgängig</Text>
            </Pressable>
          </View>
        )}
      </View>
      {editing && <EditSheet entry={editing} onSave={save} onDelete={remove} onClose={() => setEditing(null)} />}
    </SafeAreaView>
  );
}

/** Current time, refreshed (along with the entries) every minute and on return to the app. */
function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      if (AppState.currentState === 'active') void store.sync();
    };
    const timer = setInterval(tick, 60_000);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && tick());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return now;
}

const s = StyleSheet.create({
  page: { flex: 1 },
  column: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' },
  tabs: { flexDirection: 'row', gap: 24, paddingHorizontal: 16, paddingBottom: 16 },
  tab: { minHeight: 48, justifyContent: 'center', borderBottomWidth: 3 },
  tabText: { fontSize: 22, fontWeight: '700' },
  error: { paddingHorizontal: 16, paddingBottom: 12 },
  notice: { position: 'absolute', left: 16, right: 16, bottom: 16, borderRadius: 12, padding: 16, flexDirection: 'row', gap: 16 },
  noticeText: { flex: 1, fontSize: 15 },
  undo: { fontSize: 15, fontWeight: '700' },
});
