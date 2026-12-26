import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from './api';
import { store, useStoreState } from './appStore';
import { InvitesCard } from './InvitesCard';
import { MembersCard } from './MembersCard';
import { useTheme } from './theme';
import { Button, Card, Chip, ErrorText, Field } from './ui';

export function AccountScreen() {
  const { account, sync } = useStoreState();
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      {(!account || sync === 'signedOut') && <SignIn knownEmail={account?.email} />}
      {account && <Status />}
      {account && sync !== 'signedOut' && (
        <>
          {account.role === 'admin' && <InvitesCard />}
          {account.role === 'admin' && <MembersCard ownId={account.id} />}
          <ChangePassword />
          <DeleteAccount />
        </>
      )}
    </ScrollView>
  );
}

/** Runs one action at a time and keeps its error message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

const MODES = [['login', 'Anmelden'], ['register', 'Registrieren'], ['reset', 'Passwort vergessen']] as const;

function SignIn({ knownEmail }: { knownEmail?: string }) {
  const c = useTheme();
  const [mode, setMode] = useState<(typeof MODES)[number][0]>('login');
  const [email, setEmail] = useState(knownEmail ?? '');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const { busy, error, run } = useAction();

  const submit = () =>
    run(() =>
      mode === 'login' ? store.login(email, password)
      : mode === 'register' ? store.register(email, password, code)
      : store.reset(email, code, password));

  return (
    <Card title={knownEmail ? 'Bitte neu anmelden' : 'Mitglied werden oder anmelden'}>
      <Text style={[s.text, { color: c.muted }]}>
        {knownEmail
          ? 'Deine Sitzung ist abgelaufen. Einträge auf diesem Gerät bleiben erhalten.'
          : 'Mit einem Konto sind deine Einträge gesichert und auf allen Geräten da. Einträge von diesem Gerät werden übernommen.'}
      </Text>
      <View style={s.chips}>
        {MODES.map(([key, label]) => (
          <Chip key={key} label={label} selected={mode === key} onPress={() => { setMode(key); setCode(''); }} />
        ))}
      </View>
      {mode === 'reset' && (
        <Text style={[s.text, { color: c.muted }]}>
          Bitte einen Admin um einen Passwort-Code und wähle hier ein neues Passwort.
        </Text>
      )}
      {mode === 'register' && (
        <Text style={[s.text, { color: c.muted }]}>Neue Mitglieder brauchen einen Einladungscode von einem Admin.</Text>
      )}
      <Field
        accessibilityLabel="E-Mail" placeholder="E-Mail" value={email} onChangeText={setEmail}
        autoComplete="email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
      />
      {mode !== 'login' && (
        <Field
          accessibilityLabel="Code" placeholder={mode === 'register' ? 'Einladungscode' : 'Passwort-Code'} value={code} onChangeText={setCode}
          autoCapitalize="characters" autoCorrect={false} autoComplete="off"
        />
      )}
      <Field
        accessibilityLabel="Passwort" value={password} onChangeText={setPassword} secureTextEntry
        placeholder={mode === 'login' ? 'Passwort' : 'Neues Passwort (ab 10 Zeichen)'}
        autoComplete={mode === 'login' ? 'current-password' : 'new-password'} onSubmitEditing={submit}
      />
      <ErrorText>{error}</ErrorText>
      <Button label={mode === 'reset' ? 'Passwort setzen' : MODES.find(([key]) => key === mode)![1]} kind="primary" busy={busy} onPress={submit} />
    </Card>
  );
}

function Status() {
  const c = useTheme();
  const { account, sync, unsynced } = useStoreState();
  const [warn, setWarn] = useState(false);
  const { busy, error, run } = useAction();
  const open = unsynced === 1 ? '1 Änderung ist' : `${unsynced} Änderungen sind`;
  const text =
    sync === 'syncing' ? 'Wird synchronisiert …'
    : sync === 'failed' ? 'Keine Verbindung. Wird automatisch erneut versucht.'
    : sync === 'signedOut' ? 'Nicht angemeldet.'
    : unsynced > 0 ? 'Wird gleich synchronisiert.'
    : 'Alles synchronisiert.';

  return (
    <Card title={account!.email} detail={account!.role === 'admin' ? 'Admin' : undefined}>
      <Text accessibilityLiveRegion="polite" style={[s.text, { color: c.muted }]}>{text}</Text>
      {warn && (
        <ErrorText>{`${open} noch nicht auf dem Server und gehen beim Abmelden verloren.`}</ErrorText>
      )}
      <ErrorText>{error}</ErrorText>
      <View style={s.actions}>
        {warn ? (
          <>
            <Button label="Trotzdem abmelden" kind="danger" busy={busy} onPress={() => run(() => store.logout(true))} />
            <Button label="Abbrechen" onPress={() => setWarn(false)} />
          </>
        ) : (
          <>
            <Button
              label={sync === 'signedOut' ? 'Von diesem Gerät entfernen' : 'Abmelden'}
              busy={busy}
              onPress={() => run(async () => {
                if (!(await store.logout())) setWarn(true);
              })}
            />
            {sync === 'failed' && <Button label="Erneut versuchen" onPress={() => void store.sync()} />}
          </>
        )}
      </View>
    </Card>
  );
}

function ChangePassword() {
  const c = useTheme();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();
  const submit = () => {
    setDone(false);
    return run(async () => {
      await store.changePassword(current, password);
      setCurrent('');
      setPassword('');
      setDone(true);
    });
  };
  return (
    <Card title="Passwort ändern">
      <Field accessibilityLabel="Aktuelles Passwort" placeholder="Aktuelles Passwort" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
      <Field accessibilityLabel="Neues Passwort" placeholder="Neues Passwort (ab 10 Zeichen)" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" onSubmitEditing={submit} />
      <ErrorText>{error}</ErrorText>
      {done && <Text accessibilityRole="alert" style={[s.text, { color: c.ink }]}>Passwort geändert. Andere Geräte wurden abgemeldet.</Text>}
      <Button label="Passwort ändern" busy={busy} onPress={submit} />
    </Card>
  );
}

function DeleteAccount() {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction();
  if (!open) return <Button label="Konto löschen" kind="danger" onPress={() => setOpen(true)} />;
  return (
    <Card title="Konto löschen">
      <Text style={[s.text, { color: c.muted }]}>
        Das Konto und alle Einträge werden sofort und endgültig gelöscht, auf dem Server und auf diesem Gerät.
      </Text>
      <Field accessibilityLabel="Passwort zur Bestätigung" placeholder="Passwort zur Bestätigung" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
      <ErrorText>{error}</ErrorText>
      <View style={s.actions}>
        <Button label="Endgültig löschen" kind="danger" busy={busy} onPress={() => run(() => store.deleteAccount(password))} />
        <Button label="Abbrechen" onPress={() => setOpen(false)} />
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingBottom: 80, gap: 16 },
  text: { fontSize: 15, lineHeight: 21 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginHorizontal: -16 },
});
