// Runs the real app store against the real Worker (local workerd and D1).
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createApi, type Api } from '../../src/api.ts';
import { createBackup, readBackup } from '../../src/backup.ts';
import { createStore } from '../../src/store.ts';

const dir = join(import.meta.dirname, '..');
const wrangler = join(dir, 'node_modules/wrangler/bin/wrangler.js');
const data = mkdtempSync(join(tmpdir(), 'tagyourlife-'));
let server: ChildProcess;
let url: string;
let api: Api;

const env = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' };
const d1 = (...args: string[]) =>
  execFileSync(process.execPath, [wrangler, 'd1', ...args, '--local', '--persist-to', data], { cwd: dir, env, stdio: 'pipe' }).toString();

before(async () => {
  mkdirSync(join(dir, '../dist'), { recursive: true });
  d1('migrations', 'apply', 'DB');
  d1('execute', 'DB', '--command', "WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 99) INSERT INTO invites (code) SELECT 'TEST' || i FROM n");
  const probe = createServer().listen(0);
  await new Promise((r) => probe.once('listening', r));
  const { port } = probe.address() as AddressInfo;
  await new Promise((r) => probe.close(r));
  url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [wrangler, 'dev', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0', '--persist-to', data], { cwd: dir, env, stdio: 'ignore' });
  for (let i = 0; ; i++) {
    if (await fetch(`${url}/api/none`).then((r) => r.status === 404, () => false)) break;
    assert.ok(i < 200, 'server did not start');
    await new Promise((r) => setTimeout(r, 200));
  }
  // Every call comes from another address, so that the tests do not run into the IP limit.
  const plain = globalThis.fetch;
  let n = 0;
  globalThis.fetch = (input, init) => {
    const headers = new Headers(init?.headers);
    if (!headers.has('CF-Connecting-IP')) headers.set('CF-Connecting-IP', `10.0.${n >> 8}.${n++ & 255}`);
    return plain(input, { ...init, headers });
  };
  api = createApi(url);
});
after(() => {
  server?.kill();
  rmSync(data, { recursive: true, force: true });
});

const PASSWORD = 'correct horse battery';
let count = 0;
const newEmail = () => `person${count++}@example.com`;
const invite = () => `TEST${invites++}`;
let invites = 0;
const fails = (promise: Promise<unknown>, code: string) =>
  assert.rejects(promise, (e: Error) => (assert.equal(e.message, code), true));

function device() {
  const disk = new Map<string, string>();
  let token: string | null = null;
  const deps = {
    api,
    storage: {
      getAllKeys: async () => [...disk.keys()],
      multiGet: async (keys: string[]) => keys.map((k) => [k, disk.get(k) ?? null] as const),
      multiSet: async (pairs: [string, string][]) => pairs.forEach(([k, v]) => disk.set(k, v)),
      multiRemove: async (keys: string[]) => keys.forEach((k) => disk.delete(k)),
    },
    tokens: { get: async () => token, set: async (t: string | null) => void (token = t) },
  };
  return { disk, open: async () => { const s = createStore(deps); await s.load(); return s; }, token: () => token! };
}
const texts = (s: { getState(): { entries: { text: string }[] } }) => s.getState().entries.map((e) => e.text).sort();

test('register, log in, wrong input', async () => {
  const email = newEmail();
  await fails(api.register('nonsense', PASSWORD, invite()), 'invalid_email');
  await fails(api.register(email, 'short', invite()), 'weak_password');
  const { user } = await api.register(` ${email.toUpperCase()} `, PASSWORD, invite());
  assert.deepEqual([user.email, user.role], [email, 'member']);
  await fails(api.register(email, PASSWORD, invite()), 'email_taken');
  await fails(api.login(email, 'wrong password'), 'wrong_login');
  await fails(api.login(newEmail(), PASSWORD), 'wrong_login');
  assert.equal((await api.login(email, PASSWORD)).user.id, user.id);
  await fails(api.sync('invented', 0, []), 'signed_out');
});

test('too many attempts for one email are stopped', async () => {
  const email = newEmail();
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push(await api.login(email, 'wrong password').catch((e) => e.message));
  assert.equal(codes[0], 'wrong_login');
  assert.equal(codes.at(-1), 'too_many_attempts');
});

test('two devices: first upload, edits, deletion, conflict, restart', async () => {
  const email = newEmail();
  const [devA, devB] = [device(), device()];
  const a = await devA.open();
  a.add('before the account');
  await a.register(email, PASSWORD, invite());
  await a.sync();
  const b = await devB.open();
  b.add('from b');
  await b.login(email, PASSWORD);
  await b.sync();
  await a.sync();
  assert.deepEqual(texts(a), ['before the account', 'from b']);
  assert.deepEqual(texts(b), texts(a));

  const shared = a.getState().entries.find((e) => e.text === 'from b')!;
  // A edits first, B later, but A reaches the server last: B's later edit wins on both.
  a.put({ ...shared, text: 'edit a' });
  await new Promise((r) => setTimeout(r, 5));
  b.put({ ...shared, text: 'edit b', at: shared.at - 40 * 86400000 });
  await b.sync();
  await a.sync();
  assert.deepEqual(texts(a), ['before the account', 'edit b']);

  a.remove(a.getState().entries.find((e) => e.text === 'before the account')!);
  await a.sync();
  await b.sync();
  assert.deepEqual(texts(b), ['edit b']);
  assert.equal(b.getState().unsynced, 0);
  assert.deepEqual(texts(await devB.open()), ['edit b']);
});

test('large first upload arrives completely', async () => {
  const email = newEmail();
  const devA = device();
  const list = Array.from({ length: 1234 }, (_, i) => ({ id: `e${i}`, text: `t${i}`, at: 1_700_000_000_000 + i }));
  devA.disk.set('entries:2023-11', JSON.stringify(list));
  const a = await devA.open();
  await a.register(email, PASSWORD, invite());
  await a.sync();
  assert.equal(a.getState().unsynced, 0);
  const b = await device().open();
  await b.login(email, PASSWORD);
  await b.sync();
  assert.deepEqual(texts(b), texts(a));
});

test('a backup restores deleted entries, on every device', async () => {
  const email = newEmail();
  const a = await device().open();
  await a.register(email, PASSWORD, invite());
  a.add('one');
  const gone = a.add('two');
  const backup = createBackup(a.getState().entries, Date.now());
  await a.sync();
  a.remove(gone);
  await a.sync();
  assert.equal(a.importEntries(readBackup(backup.content)!), 1);
  assert.equal(a.importEntries(readBackup(backup.content)!), 0);
  await a.sync();
  const b = await device().open();
  await b.login(email, PASSWORD);
  await b.sync();
  assert.deepEqual(texts(b), ['one', 'two']);
});

test('members are separated, also with equal entry ids', async () => {
  const [x, y] = [await api.register(newEmail(), PASSWORD, invite()), await api.register(newEmail(), PASSWORD, invite())];
  const change = { id: 'same', at: 1, deleted: false, updatedAt: 1 };
  await api.sync(x.token, 0, [{ ...change, text: 'x' }]);
  assert.deepEqual((await api.sync(y.token, 0, [])).changes, []);
  await api.sync(y.token, 0, [{ ...change, text: 'y' }]);
  assert.deepEqual((await api.sync(x.token, 0, [])).changes.map((c) => c.text), ['x']);
});

test('logout clears the device, keeps unsynced entries unless forced; other accounts are refused', async () => {
  const [email, other] = [newEmail(), newEmail()];
  await api.register(other, PASSWORD, invite());
  const dev = device();
  const s = await dev.open();
  await s.register(email, PASSWORD, invite());
  await s.sync();
  await api.logout(dev.token());
  s.add('written while signed out by the server');
  await s.sync();
  assert.equal(s.getState().sync, 'signedOut');
  assert.equal(await s.logout(), false);
  assert.equal(s.getState().entries.length, 1);
  await fails(s.login(other, PASSWORD), 'other_account');
  await s.login(email, PASSWORD);
  await s.sync();
  assert.equal(await s.logout(), true);
  assert.deepEqual([s.getState().entries, s.getState().account, dev.disk.size], [[], null, 0]);
  await s.login(email, PASSWORD);
  await s.sync();
  assert.equal(s.getState().entries.length, 1);
});

test('changing the password signs out other devices; deleting the account removes it', async () => {
  const email = newEmail();
  const one = await api.register(email, PASSWORD, invite());
  const two = await api.login(email, PASSWORD);
  await fails(api.changePassword(one.token, 'wrong password', 'another password'), 'wrong_password');
  await api.changePassword(one.token, PASSWORD, 'another password');
  await fails(api.sync(two.token, 0, []), 'signed_out');
  await api.sync(one.token, 0, []);
  await api.deleteAccount(one.token, 'another password');
  await fails(api.sync(one.token, 0, []), 'signed_out');
  await api.register(email, PASSWORD, invite());
});

test('admin: list, block, reset code, roles, delete; members may not', async () => {
  const boss = await api.register('boss@example.com', PASSWORD, invite());
  const email = newEmail();
  const m = await api.register(email, PASSWORD, invite());
  for (const call of [
    () => api.members(m.token, '', 0),
    () => api.updateMember(m.token, m.user.id, { role: 'admin' }),
    () => api.createResetCode(m.token, boss.user.id),
    () => api.deleteMember(m.token, boss.user.id),
  ]) {
    await fails(call(), 'forbidden');
  }
  d1('execute', 'DB', '--command', "UPDATE users SET role = 'admin' WHERE email = 'boss@example.com'");

  const { members } = await api.members(boss.token, email.toUpperCase(), 0);
  assert.deepEqual(members.map((x) => [x.email, x.role, x.blocked]), [[email, 'member', false]]);
  assert.ok(!('password_hash' in members[0]));
  await fails(api.updateMember(boss.token, boss.user.id, { role: 'member' }), 'own_account');
  await fails(api.deleteMember(boss.token, 'nobody'), 'not_found');

  await api.updateMember(boss.token, m.user.id, { blocked: true });
  await fails(api.sync(m.token, 0, []), 'signed_out');
  await fails(api.login(email, PASSWORD), 'blocked');
  await api.updateMember(boss.token, m.user.id, { blocked: false });

  const { code } = await api.createResetCode(boss.token, m.user.id);
  await fails(api.reset(email, 'AAAAAAAAAA', 'brand new password'), 'wrong_code');
  const again = await api.reset(email, code.toLowerCase(), 'brand new password');
  await fails(api.reset(email, code, 'brand new password'), 'wrong_code');

  await api.updateMember(boss.token, m.user.id, { role: 'admin' });
  assert.equal((await api.sync(again.token, 0, [])).user.role, 'admin');
  await api.deleteMember(boss.token, m.user.id);
  await fails(api.sync(again.token, 0, []), 'signed_out');
});

test('only an invite admits, once, and only while valid', async () => {
  d1('execute', 'DB', '--command', "INSERT INTO invites (code, role, expires_at) VALUES ('CHIEF', 'admin', 9e15), ('OLD', 'admin', 1)");
  await fails(api.register(newEmail(), PASSWORD, ''), 'wrong_invite');
  await fails(api.register(newEmail(), PASSWORD, 'OLD'), 'wrong_invite');
  const email = newEmail();
  const chief = await api.register(email, PASSWORD, 'chief ');
  assert.equal(chief.user.role, 'admin');
  await fails(api.register(newEmail(), PASSWORD, 'CHIEF'), 'wrong_invite');

  const { code } = await api.createInvite(chief.token);
  assert.ok((await api.invites(chief.token)).invites.some((i) => i.code === code));
  await fails(api.register(email, PASSWORD, code), 'email_taken'); // does not use up the code
  const race = await Promise.allSettled([1, 2, 3].map(() => api.register(newEmail(), PASSWORD, code)));
  const joined = race.filter((r) => r.status === 'fulfilled');
  assert.deepEqual(joined.map((r) => r.value.user.role), ['member']);
  await fails(api.createInvite(joined[0].value.token), 'forbidden');
  await fails(api.invites(joined[0].value.token), 'forbidden');

  const withdrawn = await api.createInvite(chief.token);
  await api.deleteInvite(chief.token, withdrawn.code);
  await fails(api.register(newEmail(), PASSWORD, withdrawn.code), 'wrong_invite');
});

test('malformed requests are refused, not stored', async () => {
  const { token } = await api.register(newEmail(), PASSWORD, invite());
  const send = (body: string) =>
    fetch(`${url}/api/sync`, { method: 'POST', body, headers: { Authorization: `Bearer ${token}` } }).then((r) => r.status);
  for (const body of ['', '[]', '{"since":-1,"changes":[]}', '{"since":0,"changes":[null]}', '{"since":0,"changes":[{"id":"a","text":"x","at":"y","updatedAt":1}]}']) {
    assert.equal(await send(body), 400, body);
  }
});
