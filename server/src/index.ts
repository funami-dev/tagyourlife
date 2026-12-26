import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { hashPassword, newCode, newToken, sha256, verifyPassword } from './crypto.ts';

type User = { id: string; email: string; role: 'member' | 'admin' };
type App = { Bindings: Env; Variables: { user: User; tokenHash: string } };

const DAY = 24 * 60 * 60 * 1000;
const SESSION_LIFETIME = 90 * DAY;
const PAGE = 500;
const MEMBER_PAGE = 50;

class Fail extends Error {
  status: 400 | 401 | 403 | 404 | 409 | 429;
  constructor(status: Fail['status'], code: string) {
    super(code);
    this.status = status;
  }
}

const app = new Hono<App>().basePath('/api');

// Sessions travel in the Authorization header, never in cookies, so any origin may call.
app.use(cors());
app.use(bodyLimit({ maxSize: 1024 * 1024 }));
app.use(async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

app.notFound((c) => c.json({ error: 'not_found' }, 404));
app.onError((err, c) => {
  if (err instanceof Fail) return c.json({ error: err.message }, err.status);
  if (err instanceof HTTPException) return c.json({ error: 'bad_request' }, err.status);
  console.error(JSON.stringify({ message: 'unhandled', path: c.req.path, error: err.message, stack: err.stack }));
  return c.json({ error: 'internal' }, 500);
});

// --- Input ---

async function readBody(c: Context<App>): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => null);
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Fail(400, 'bad_request');
  return body as Record<string, unknown>;
}

function readString(value: unknown, max = 200): string {
  if (typeof value !== 'string' || value.length > max) throw new Fail(400, 'bad_request');
  return value;
}

function readEmail(value: unknown): string {
  const email = readString(value).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Fail(400, 'invalid_email');
  return email;
}

function readNewPassword(value: unknown): string {
  const password = readString(value);
  if (password.length < 10) throw new Fail(400, 'weak_password');
  return password;
}

const readTime = (value: unknown): number => {
  if (!Number.isSafeInteger(value) || (value as number) < 0 || (value as number) > 8.64e15) {
    throw new Fail(400, 'bad_request');
  }
  return value as number;
};

// --- Sessions ---

async function limit(c: Context<App>, email?: string) {
  const ip = await c.env.IP_LIMIT.limit({ key: c.req.header('CF-Connecting-IP') ?? 'unknown' });
  if (!ip.success) throw new Fail(429, 'too_many_attempts');
  if (email && !(await c.env.EMAIL_LIMIT.limit({ key: email })).success) throw new Fail(429, 'too_many_attempts');
}

async function startSession(env: Env, user: User) {
  const token = newToken();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?').bind(user.id, now),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, refreshed_at, expires_at) VALUES (?, ?, ?, ?)')
      .bind(sha256(token), user.id, now, now + SESSION_LIFETIME),
    env.DB.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(now, user.id),
  ]);
  return { token, user };
}

const signedIn = createMiddleware<App>(async (c, next) => {
  const token = /^Bearer (.+)$/.exec(c.req.header('Authorization') ?? '')?.[1];
  if (!token) throw new Fail(401, 'signed_out');
  const tokenHash = sha256(token);
  const now = Date.now();
  const row = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.role, s.refreshed_at FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.blocked = 0`,
  ).bind(tokenHash, now).first<User & { refreshed_at: number }>();
  if (!row) throw new Fail(401, 'signed_out');
  if (now - row.refreshed_at > DAY) {
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE sessions SET refreshed_at = ?, expires_at = ? WHERE token_hash = ?')
        .bind(now, now + SESSION_LIFETIME, tokenHash),
      c.env.DB.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(now, row.id),
    ]);
  }
  c.set('user', { id: row.id, email: row.email, role: row.role });
  c.set('tokenHash', tokenHash);
  await next();
});

const adminOnly = createMiddleware<App>(async (c, next) => {
  if (c.get('user').role !== 'admin') throw new Fail(403, 'forbidden');
  await next();
});

async function checkOwnPassword(c: Context<App>, password: unknown) {
  const user = c.get('user');
  await limit(c, user.email);
  const row = await c.env.DB.prepare('SELECT password_hash FROM users WHERE id = ?')
    .bind(user.id).first<{ password_hash: string }>();
  if (!(await verifyPassword(readString(password), row?.password_hash))) throw new Fail(403, 'wrong_password');
}

// --- Account ---

const findInvite = (env: Env, code: string) =>
  env.DB.prepare('SELECT role FROM invites WHERE code = ? AND expires_at > ?')
    .bind(code, Date.now()).first<{ role: User['role'] }>();

app.post('/auth/register', async (c) => {
  const body = await readBody(c);
  const email = readEmail(body.email);
  const password = readNewPassword(body.password);
  const code = readString(body.invite).trim().toUpperCase();
  await limit(c, email);
  const invite = await findInvite(c.env, code);
  if (!invite) throw new Fail(403, 'wrong_invite');

  const user: User = { id: crypto.randomUUID(), email, role: invite.role };
  const passwordHash = await hashPassword(password);
  const now = Date.now();
  // One transaction: the account needs the invite to still exist, and only a new account uses it up.
  const [created] = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO users (id, email, password_hash, role, created_at, last_seen_at)
       SELECT ?1, ?2, ?3, role, ?4, ?4 FROM invites WHERE code = ?5 AND expires_at > ?4
       ON CONFLICT (email) DO NOTHING`,
    ).bind(user.id, email, passwordHash, now, code),
    c.env.DB.prepare('DELETE FROM invites WHERE code = ? AND EXISTS (SELECT 1 FROM users WHERE id = ?)')
      .bind(code, user.id),
  ]);
  if (created.meta.changes === 0) {
    throw (await findInvite(c.env, code)) ? new Fail(409, 'email_taken') : new Fail(403, 'wrong_invite');
  }
  return c.json(await startSession(c.env, user), 201);
});

app.post('/auth/login', async (c) => {
  const body = await readBody(c);
  const email = readEmail(body.email);
  const password = readString(body.password);
  await limit(c, email);
  const row = await c.env.DB.prepare('SELECT id, email, role, blocked, password_hash FROM users WHERE email = ?')
    .bind(email).first<User & { blocked: number; password_hash: string }>();
  const correct = await verifyPassword(password, row?.password_hash);
  if (!row || !correct) throw new Fail(403, 'wrong_login');
  if (row.blocked) throw new Fail(403, 'blocked');
  return c.json(await startSession(c.env, { id: row.id, email: row.email, role: row.role }));
});

/** Sets a new password with a one-time code that an admin created. */
app.post('/auth/reset', async (c) => {
  const body = await readBody(c);
  const email = readEmail(body.email);
  const code = readString(body.code).trim().toUpperCase();
  const password = readNewPassword(body.password);
  await limit(c, email);
  const passwordHash = await hashPassword(password);
  const user = await c.env.DB.prepare(
    `UPDATE users SET password_hash = ?, reset_hash = NULL, reset_expires_at = NULL
     WHERE email = ? AND reset_hash = ? AND reset_expires_at > ? AND blocked = 0
     RETURNING id, email, role`,
  ).bind(passwordHash, email, sha256(code), Date.now()).first<User>();
  if (!user) throw new Fail(403, 'wrong_code');
  await c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
  return c.json(await startSession(c.env, user));
});

app.post('/auth/logout', signedIn, async (c) => {
  await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(c.get('tokenHash')).run();
  return c.json({});
});

app.post('/me/password', signedIn, async (c) => {
  const body = await readBody(c);
  const password = readNewPassword(body.password);
  await checkOwnPassword(c, body.current);
  const passwordHash = await hashPassword(password);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(passwordHash, c.get('user').id),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?')
      .bind(c.get('user').id, c.get('tokenHash')),
  ]);
  return c.json({});
});

app.post('/me/delete', signedIn, async (c) => {
  await checkOwnPassword(c, (await readBody(c)).password);
  await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(c.get('user').id).run();
  return c.json({});
});

// --- Entries ---

/**
 * Stores the changes, then returns everything newer than `since`. The later edit of an entry
 * wins. Even a losing change gives the entry a new rev, so its sender receives the winner.
 */
app.post('/sync', signedIn, async (c) => {
  const body = await readBody(c);
  const since = readTime(body.since);
  if (!Array.isArray(body.changes) || body.changes.length > PAGE) throw new Fail(400, 'bad_request');
  const now = Date.now();
  const changes = body.changes.map((item: unknown) => {
    if (typeof item !== 'object' || item === null) throw new Fail(400, 'bad_request');
    const change = item as Record<string, unknown>;
    const deleted = change.deleted === true;
    return {
      id: readString(change.id, 64),
      text: deleted ? '' : readString(change.text, 1000),
      at: readTime(change.at),
      deleted: deleted ? 1 : 0,
      // A device whose clock runs ahead must not win forever.
      updatedAt: Math.min(readTime(change.updatedAt), now),
    };
  });

  const db = c.env.DB;
  const user = c.get('user');
  if (changes.length > 0) {
    await db.batch([
      db.prepare('UPDATE users SET rev = rev + ? WHERE id = ?').bind(changes.length, user.id),
      db.prepare(
        `INSERT INTO entries (user_id, id, text, at, deleted, updated_at, rev)
         SELECT ?1, value ->> 'id', value ->> 'text', value ->> 'at', value ->> 'deleted', value ->> 'updatedAt',
                (SELECT rev FROM users WHERE id = ?1) - json_array_length(?2) + key + 1
         FROM json_each(?2) WHERE true
         ON CONFLICT (user_id, id) DO UPDATE SET
           text = iif(excluded.updated_at >= updated_at, excluded.text, text),
           at = iif(excluded.updated_at >= updated_at, excluded.at, at),
           deleted = iif(excluded.updated_at >= updated_at, excluded.deleted, deleted),
           updated_at = max(excluded.updated_at, updated_at),
           rev = excluded.rev`,
      ).bind(user.id, JSON.stringify(changes)),
    ]);
  }
  const { results } = await db.prepare(
    'SELECT id, text, at, deleted, rev FROM entries WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ?',
  ).bind(user.id, since, PAGE).all<{ id: string; text: string; at: number; deleted: number; rev: number }>();
  return c.json({
    user,
    rev: results.at(-1)?.rev ?? since,
    more: results.length === PAGE,
    changes: results.map(({ id, text, at, deleted }) => ({ id, text, at, deleted: deleted === 1 })),
  });
});

// --- Member management. Admins see accounts, never entries. ---

app.use('/admin/*', signedIn, adminOnly);

app.get('/admin/members', async (c) => {
  const offset = Math.max(0, Math.trunc(Number(c.req.query('offset'))) || 0);
  const { results } = await c.env.DB.prepare(
    `SELECT id, email, role, blocked, created_at AS createdAt, last_seen_at AS lastSeenAt FROM users
     WHERE instr(email, ?) > 0 ORDER BY email LIMIT ? OFFSET ?`,
  ).bind((c.req.query('query') ?? '').trim().toLowerCase(), MEMBER_PAGE + 1, offset)
    .all<User & { blocked: number; createdAt: number; lastSeenAt: number }>();
  return c.json({
    members: results.slice(0, MEMBER_PAGE).map((m) => ({ ...m, blocked: m.blocked === 1 })),
    more: results.length > MEMBER_PAGE,
  });
});

/** Admins cannot lock themselves out: their own account is off limits here. */
function otherMember(c: Context<App>): string {
  const id = readString(c.req.param('id'));
  if (id === c.get('user').id) throw new Fail(400, 'own_account');
  return id;
}

app.patch('/admin/members/:id', async (c) => {
  const id = otherMember(c);
  const { role, blocked } = await readBody(c);
  const db = c.env.DB;
  const statements = [];
  if (role === 'member' || role === 'admin') {
    statements.push(db.prepare('UPDATE users SET role = ? WHERE id = ?').bind(role, id));
  }
  if (typeof blocked === 'boolean') {
    statements.push(db.prepare('UPDATE users SET blocked = ? WHERE id = ?').bind(blocked ? 1 : 0, id));
    if (blocked) statements.push(db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id));
  }
  if (statements.length === 0) throw new Fail(400, 'bad_request');
  const [first] = await db.batch(statements);
  if (first.meta.changes === 0) throw new Fail(404, 'not_found');
  return c.json({});
});

app.post('/admin/members/:id/reset', async (c) => {
  const code = newCode();
  const { meta } = await c.env.DB.prepare('UPDATE users SET reset_hash = ?, reset_expires_at = ? WHERE id = ?')
    .bind(sha256(code), Date.now() + DAY, otherMember(c)).run();
  if (meta.changes === 0) throw new Fail(404, 'not_found');
  return c.json({ code });
});

app.delete('/admin/members/:id', async (c) => {
  const row = await c.env.DB.prepare('DELETE FROM users WHERE id = ? RETURNING id').bind(otherMember(c)).first();
  if (!row) throw new Fail(404, 'not_found');
  return c.json({});
});

app.get('/admin/invites', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT code, role, expires_at AS expiresAt FROM invites WHERE expires_at > ? ORDER BY expires_at DESC',
  ).bind(Date.now()).all();
  return c.json({ invites: results });
});

app.post('/admin/invites', async (c) => {
  const now = Date.now();
  const invite = { code: newCode(), role: 'member', expiresAt: now + 7 * DAY };
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM invites WHERE expires_at <= ?').bind(now),
    c.env.DB.prepare('INSERT INTO invites (code, created_at, expires_at) VALUES (?, ?, ?)')
      .bind(invite.code, now, invite.expiresAt),
  ]);
  return c.json(invite, 201);
});

app.delete('/admin/invites/:code', async (c) => {
  await c.env.DB.prepare('DELETE FROM invites WHERE code = ?').bind(c.req.param('code')).run();
  return c.json({});
});

export default app;
