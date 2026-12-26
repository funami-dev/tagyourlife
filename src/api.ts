// Client for the server in ./server. Free of React Native imports, so the server tests can use it.

export type Account = { id: string; email: string; role: 'member' | 'admin' };
export type Session = { token: string; user: Account };
export type Change = { id: string; text: string; at: number; deleted: boolean };
export type SyncResult = { user: Account; rev: number; more: boolean; changes: Change[] };
export type Member = Account & { blocked: boolean; createdAt: number; lastSeenAt: number };
export type Invite = { code: string; role: Account['role']; expiresAt: number };
export type Api = ReturnType<typeof createApi>;

export class ApiError extends Error {}

const MESSAGES: Record<string, string> = {
  offline: 'Keine Verbindung zum Server.',
  invalid_email: 'Bitte eine gültige E-Mail-Adresse eingeben.',
  weak_password: 'Das Passwort braucht mindestens 10 Zeichen.',
  email_taken: 'Für diese E-Mail-Adresse gibt es schon ein Konto.',
  wrong_login: 'E-Mail-Adresse oder Passwort ist falsch.',
  wrong_password: 'Das Passwort ist falsch.',
  wrong_invite: 'Der Einladungscode ist falsch, abgelaufen oder schon benutzt.',
  wrong_code: 'Der Code ist falsch oder abgelaufen.',
  blocked: 'Dieses Konto ist gesperrt.',
  too_many_attempts: 'Zu viele Versuche. Bitte warte eine Minute.',
  signed_out: 'Bitte melde dich neu an.',
  forbidden: 'Dafür fehlen dir die Rechte.',
  not_found: 'Dieses Mitglied gibt es nicht mehr.',
  other_account: 'Auf diesem Gerät liegen Einträge eines anderen Kontos. Entferne sie zuerst.',
};
export const errorMessage = (error: unknown) =>
  (error instanceof ApiError && MESSAGES[error.message]) || 'Das hat nicht geklappt. Bitte versuche es noch einmal.';

export function createApi(baseUrl: string) {
  async function call<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 20_000);
    try {
      const response = await fetch(`${baseUrl}/api${path}`, {
        method,
        signal: abort.signal,
        headers: {
          ...(token && { Authorization: `Bearer ${token}` }),
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new ApiError(String(result?.error));
      return result as T;
    } catch (error) {
      throw error instanceof ApiError ? error : new ApiError('offline');
    } finally {
      clearTimeout(timer);
    }
  }
  const post = <T = object>(path: string, body: unknown, token?: string) => call<T>('POST', path, token, body);
  const member = (id: string) => `/admin/members/${encodeURIComponent(id)}`;

  return {
    register: (email: string, password: string, invite: string) =>
      post<Session>('/auth/register', { email, password, invite }),
    login: (email: string, password: string) => post<Session>('/auth/login', { email, password }),
    reset: (email: string, code: string, password: string) => post<Session>('/auth/reset', { email, code, password }),
    logout: (token: string) => post('/auth/logout', {}, token),
    changePassword: (token: string, current: string, password: string) =>
      post('/me/password', { current, password }, token),
    deleteAccount: (token: string, password: string) => post('/me/delete', { password }, token),
    sync: (token: string, since: number, changes: (Change & { updatedAt: number })[]) =>
      post<SyncResult>('/sync', { since, changes }, token),
    members: (token: string, query: string, offset: number) =>
      call<{ members: Member[]; more: boolean }>(
        'GET', `/admin/members?query=${encodeURIComponent(query)}&offset=${offset}`, token),
    updateMember: (token: string, id: string, change: { role?: Account['role']; blocked?: boolean }) =>
      call('PATCH', member(id), token, change),
    createResetCode: (token: string, id: string) => post<{ code: string }>(`${member(id)}/reset`, {}, token),
    invites: (token: string) => call<{ invites: Invite[] }>('GET', '/admin/invites', token),
    createInvite: (token: string) => post<Invite>('/admin/invites', {}, token),
    deleteInvite: (token: string, code: string) => call('DELETE', `/admin/invites/${encodeURIComponent(code)}`, token),
    deleteMember: (token: string, id: string) => call('DELETE', member(id), token),
  };
}
