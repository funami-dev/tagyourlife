import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { errorMessage, type Member } from './api';
import { store } from './appStore';
import { useAction } from './AccountScreen';
import { formatDate } from './model';
import { useTheme } from './theme';
import { Button, Card, ErrorText, Field } from './ui';

export function MembersCard({ ownId }: { ownId: string }) {
  const c = useTheme();
  const [query, setQuery] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [more, setMore] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const page = await store.admin.members(query, 0);
        if (!current) return;
        setMembers(page.members);
        setMore(page.more);
        setLoaded(true);
        setError('');
      } catch (e) {
        if (current) setError(errorMessage(e));
      }
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);

  async function loadMore() {
    try {
      const page = await store.admin.members(query, members.length);
      setMembers([...members, ...page.members.filter((m) => !members.some((x) => x.id === m.id))]);
      setMore(page.more);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Card title="Mitglieder">
      <Field accessibilityLabel="Mitglieder suchen" placeholder="E-Mail suchen" value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} autoComplete="off" />
      <ErrorText>{error}</ErrorText>
      {loaded && members.length === 0 && <Text style={{ color: c.muted }}>Niemand gefunden.</Text>}
      <View>
        {members.map((m) => {
          const own = m.id === ownId;
          const tags = [own && 'Du', m.role === 'admin' && 'Admin', m.blocked && 'Gesperrt'].filter(Boolean);
          return (
            <View key={m.id} style={[s.member, { borderColor: c.line }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: openId === m.id }}
                disabled={own}
                onPress={() => setOpenId(openId === m.id ? null : m.id)}
                style={s.head}>
                <Text numberOfLines={1} style={[s.email, { color: c.ink }]}>{m.email}</Text>
                <Text style={{ color: c.muted }}>
                  {[...tags, `aktiv ${formatDate(m.lastSeenAt)}`].join(' · ')}
                </Text>
              </Pressable>
              {openId === m.id && (
                <MemberActions
                  member={m}
                  onChange={(next) => setMembers((list) => list.flatMap((x) => (x.id !== m.id ? [x] : next ? [next] : [])))}
                />
              )}
            </View>
          );
        })}
      </View>
      {more && <Button label="Mehr laden" onPress={loadMore} />}
    </Card>
  );
}

function MemberActions({ member, onChange }: { member: Member; onChange: (next: Member | null) => void }) {
  const c = useTheme();
  const [confirm, setConfirm] = useState(false);
  const [code, setCode] = useState('');
  const { busy, error, run } = useAction();

  const update = (change: { role?: Member['role']; blocked?: boolean }) =>
    run(async () => {
      await store.admin.update(member.id, change);
      onChange({ ...member, ...change });
    });

  return (
    <View style={s.actions}>
      <ErrorText>{error}</ErrorText>
      {!!code && (
        <Text selectable style={[s.code, { color: c.ink }]}>
          Code: {code}{'\n'}
          <Text style={{ color: c.muted }}>24 Stunden gültig, einmal verwendbar. Er wird nur jetzt angezeigt.</Text>
        </Text>
      )}
      {confirm ? (
        <>
          <Text style={[s.code, { color: c.ink }]}>Konto und alle Einträge von {member.email} endgültig löschen?</Text>
          <Button label="Endgültig löschen" kind="danger" busy={busy} onPress={() => run(async () => {
            await store.admin.remove(member.id);
            onChange(null);
          })} />
          <Button label="Abbrechen" onPress={() => setConfirm(false)} />
        </>
      ) : (
        <>
          <Button label="Passwort-Code erstellen" busy={busy} onPress={() => run(async () => setCode((await store.admin.createResetCode(member.id)).code))} />
          <Button
            label={member.role === 'admin' ? 'Adminrechte entziehen' : 'Zum Admin machen'} busy={busy}
            onPress={() => update({ role: member.role === 'admin' ? 'member' : 'admin' })}
          />
          <Button label={member.blocked ? 'Entsperren' : 'Sperren'} busy={busy} onPress={() => update({ blocked: !member.blocked })} />
          <Button label="Löschen" kind="danger" busy={busy} onPress={() => setConfirm(true)} />
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  member: { borderTopWidth: StyleSheet.hairlineWidth },
  head: { paddingVertical: 12, gap: 2 },
  email: { fontSize: 16 },
  actions: { paddingBottom: 8, alignItems: 'flex-start', marginLeft: -16 },
  code: { fontSize: 15, lineHeight: 22, paddingLeft: 16 },
});
