import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { errorMessage, type Invite } from './api';
import { store } from './appStore';
import { useAction } from './AccountScreen';
import { formatDate } from './model';
import { useTheme } from './theme';
import { Button, Card, ErrorText } from './ui';

export function InvitesCard() {
  const c = useTheme();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [loadError, setLoadError] = useState('');
  const { busy, error, run } = useAction();

  useEffect(() => {
    store.admin.invites().then((r) => setInvites(r.invites), (e) => setLoadError(errorMessage(e)));
  }, []);

  return (
    <Card title="Einladungen">
      <Text style={[s.text, { color: c.muted }]}>
        Ein Code gilt 7 Tage und für ein neues Mitglied. Gib ihn persönlich weiter.
      </Text>
      <ErrorText>{error || loadError}</ErrorText>
      {invites.map((invite) => (
        <View key={invite.code} style={s.row}>
          <View style={s.info}>
            <Text selectable style={[s.code, { color: c.ink }]}>{invite.code}</Text>
            <Text style={{ color: c.muted }}>
              {invite.role === 'admin' ? 'Admin · ' : ''}bis {formatDate(invite.expiresAt)}
            </Text>
          </View>
          <Button label="Zurückziehen" kind="danger" busy={busy} onPress={() => run(async () => {
            await store.admin.deleteInvite(invite.code);
            setInvites((list) => list.filter((x) => x.code !== invite.code));
          })} />
        </View>
      ))}
      <Button label="Einladung erstellen" kind="primary" busy={busy} onPress={() => run(async () => {
        const invite = await store.admin.createInvite();
        setInvites((list) => [invite, ...list]);
      })} />
    </Card>
  );
}

const s = StyleSheet.create({
  text: { fontSize: 15, lineHeight: 21 },
  row: { flexDirection: 'row', alignItems: 'center', marginRight: -16 },
  info: { flex: 1, minWidth: 0 },
  code: { fontSize: 18, fontWeight: '600', letterSpacing: 1 },
});
