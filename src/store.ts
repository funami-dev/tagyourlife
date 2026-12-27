// Entries on this device, plus synchronisation once signed in. The device always works on its
// own copy; the server is only a way to bring the copies of several devices together.
import { ApiError, type Account, type Api, type Session } from './api.ts';
import { cleanText, sortEntries, type Entry } from './model.ts';

const PREFIX = 'entries:';
const SYNC_KEY = 'sync';
const BATCH = 500;
/** One key per UTC month, so a key never depends on the device's time zone. */
const monthKey = (at: number) => PREFIX + new Date(at).toISOString().slice(0, 7);

export type Storage = {
  getAllKeys(): Promise<readonly string[]>;
  multiGet(keys: string[]): Promise<readonly (readonly [string, string | null])[]>;
  multiSet(pairs: [string, string][]): Promise<void>;
  multiRemove(keys: string[]): Promise<void>;
};
export type TokenStorage = { get(): Promise<string | null>; set(token: string | null): Promise<void> };

export type StoreState = {
  status: 'loading' | 'ready' | 'failed';
  saveFailed: boolean;
  entries: Entry[];
  account: Account | null;
  sync: 'idle' | 'syncing' | 'failed' | 'signedOut';
  /** Changes the server does not have yet. */
  unsynced: number;
};
/** `pending` maps the id of each unsynced entry to the time of its last edit. */
type SyncRecord = { account: Account | null; rev: number; pending: Record<string, number> };

export type Store = ReturnType<typeof createStore>;

export function createStore(deps: { storage: Storage; tokens: TokenStorage; api: Api | null }) {
  const { storage, tokens, api } = deps;
  let state: StoreState = {
    status: 'loading', saveFailed: false, entries: [], account: null, sync: 'idle', unsynced: 0,
  };
  const listeners = new Set<() => void>();
  let token: string | null = null;
  let rev = 0;
  let pending = new Map<string, number>();
  let lastStamp = 0;
  const unsaved = new Set<string>();
  let queue: Promise<void> = Promise.resolve();
  let syncing: Promise<void> | null = null;
  let syncAgain = false;
  let syncTimer: ReturnType<typeof setTimeout> | undefined;

  function set(patch: Partial<StoreState>) {
    state = { ...state, ...patch, unsynced: pending.size };
    listeners.forEach((listener) => listener());
  }

  // --- Device storage ---

  async function read() {
    const keys = (await storage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
    const byId = new Map<string, Entry>();
    for (const [, json] of await storage.multiGet(keys)) {
      for (const entry of JSON.parse(json ?? '[]') as Entry[]) byId.set(entry.id, entry);
    }
    const [[, json]] = await storage.multiGet([SYNC_KEY]);
    const record: SyncRecord = json ? JSON.parse(json) : { account: null, rev: 0, pending: {} };
    // iOS keeps the token when the app is deleted. Without an account it means nothing.
    const savedToken = record.account && api ? await tokens.get() : null;

    rev = record.rev;
    pending = new Map(Object.entries(record.pending));
    token = savedToken;
    set({
      status: 'ready',
      entries: sortEntries([...byId.values()]),
      account: record.account,
      sync: record.account && !token ? 'signedOut' : 'idle',
    });
  }

  /** Writes run one after another; months that failed are retried with the next change. */
  function save(): Promise<void> {
    queue = queue.then(async () => {
      const keys = [...unsaved];
      unsaved.clear();
      const months = new Map<string, Entry[]>(keys.map((key) => [key, []]));
      for (const entry of state.entries) months.get(monthKey(entry.at))?.push(entry);
      const record: SyncRecord = { account: state.account, rev, pending: Object.fromEntries(pending) };
      try {
        await storage.multiSet([
          ...[...months].map(([key, list]): [string, string] => [key, JSON.stringify(list)]),
          [SYNC_KEY, JSON.stringify(record)],
        ]);
        if (state.saveFailed) set({ saveFailed: false });
      } catch {
        keys.forEach((key) => unsaved.add(key));
        set({ saveFailed: true });
      }
    });
    return queue;
  }

  /** Puts and removes entries by id in one go and marks the months to save. */
  function apply(changes: { id: string; entry: Entry | null }[]): Entry[] {
    const next = new Map(changes.map((c) => [c.id, c.entry]));
    const kept = state.entries.filter((e) => {
      if (!next.has(e.id)) return true;
      unsaved.add(monthKey(e.at));
      return false;
    });
    const added = [...next.values()].filter((e) => e !== null);
    added.forEach((e) => unsaved.add(monthKey(e.at)));
    return sortEntries([...added, ...kept]);
  }

  function edit(changes: { id: string; entry: Entry | null }[]) {
    if (state.account) {
      lastStamp = Math.max(Date.now(), lastStamp + 1);
      changes.forEach(({ id }) => pending.set(id, lastStamp));
    }
    set({ entries: apply(changes) });
    void save();
    clearTimeout(syncTimer);
    if (token) syncTimer = setTimeout(() => void sync(), 1500);
  }

  // --- Synchronisation ---

  function sync(): Promise<void> {
    if (!token) return Promise.resolve();
    if (syncing) syncAgain = true;
    else syncing = runSync(token).finally(() => (syncing = null));
    return syncing!;
  }

  async function runSync(session: string) {
    set({ sync: 'syncing' });
    try {
      do {
        syncAgain = false;
        const sent = [...pending].slice(0, BATCH);
        const byId = new Map(sent.length ? state.entries.map((e) => [e.id, e]) : []);
        const result = await api!.sync(session, rev, sent.map(([id, updatedAt]) => {
          const entry = byId.get(id);
          return { id, updatedAt, text: entry?.text ?? '', at: entry?.at ?? 0, deleted: !entry };
        }));
        if (token !== session) return;
        for (const [id, stamp] of sent) if (pending.get(id) === stamp) pending.delete(id);
        // An entry edited here in the meantime is pushed next; the server then settles which one wins.
        const received = result.changes.filter((c) => !pending.has(c.id));
        rev = result.rev;
        set({
          account: result.user,
          entries: apply(received.map(({ id, text, at, deleted }) => ({ id, entry: deleted ? null : { id, text, at } }))),
        });
        await save();
        if (result.more) syncAgain = true;
      } while ((syncAgain || pending.size > 0) && token === session);
      if (token === session) set({ sync: 'idle' });
    } catch (error) {
      if (token !== session) return;
      if (error instanceof ApiError && error.message === 'signed_out') {
        token = null;
        set({ sync: 'signedOut' });
        await tokens.set(null).catch(() => {});
      } else {
        set({ sync: 'failed' });
      }
    }
  }

  // --- Account ---

  async function start({ token: newToken, user }: Session) {
    if (state.account && state.account.id !== user.id) {
      void api!.logout(newToken).catch(() => {});
      throw new ApiError('other_account');
    }
    await tokens.set(newToken);
    token = newToken;
    if (!state.account) {
      // First sign-in on this device: everything written so far moves into the account.
      rev = 0;
      const now = Date.now();
      pending = new Map(state.entries.map((e) => [e.id, now]));
    }
    set({ account: user, sync: 'idle' });
    await save();
    void sync();
  }

  async function clearDevice() {
    clearTimeout(syncTimer);
    token = null;
    rev = 0;
    pending.clear();
    unsaved.clear();
    set({ entries: [], account: null, sync: 'idle' });
    await tokens.set(null);
    queue = queue.then(async () => {
      const keys = (await storage.getAllKeys()).filter((k) => k.startsWith(PREFIX) || k === SYNC_KEY);
      await storage.multiRemove(keys);
    }).catch(() => set({ saveFailed: true }));
    await queue;
  }

  const requireToken = () => {
    if (!token) throw new ApiError('signed_out');
    return token;
  };

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    load: () => read().catch(() => set({ status: 'failed' })),
    /** Another browser tab has written: take over its state. */
    reload() {
      queue = queue.then(async () => {
        if (state.status === 'ready' && unsaved.size === 0) await read().catch(() => set({ status: 'failed' }));
      });
      return queue;
    },
    save,
    sync,

    add(text: string): Entry {
      const at = Date.now();
      const id = `${at.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const entry = { id, text: cleanText(text), at };
      edit([{ id, entry }]);
      return entry;
    },
    /** Replaces the entry with the same id, or puts a removed one back. */
    put: (entry: Entry) => edit([{ id: entry.id, entry }]),
    remove: (entry: Entry) => edit([{ id: entry.id, entry: null }]),
    /** Adds the entries that are not here yet and returns how many that were. */
    importEntries(entries: Entry[]): number {
      const known = new Set(state.entries.map((e) => e.id));
      const missing = new Map(entries.filter((e) => !known.has(e.id)).map((e) => [e.id, e]));
      if (missing.size > 0) edit([...missing].map(([id, entry]) => ({ id, entry })));
      return missing.size;
    },

    login: async (email: string, password: string) => start(await api!.login(email, password)),
    register: async (email: string, password: string, invite: string) =>
      start(await api!.register(email, password, invite)),
    reset: async (email: string, code: string, password: string) => start(await api!.reset(email, code, password)),
    changePassword: (current: string, password: string) => api!.changePassword(requireToken(), current, password),
    async deleteAccount(password: string) {
      await api!.deleteAccount(requireToken(), password);
      await clearDevice();
    },
    /** Signs out and clears the device. Returns false, changing nothing, if unsynced entries would be lost. */
    async logout(force = false): Promise<boolean> {
      if (!force) {
        await sync();
        if (pending.size > 0) return false;
      }
      const old = token;
      await clearDevice();
      if (old) void api!.logout(old).catch(() => {});
      return true;
    },
    admin: {
      members: (query: string, offset: number) => api!.members(requireToken(), query, offset),
      update: (id: string, change: { role?: Account['role']; blocked?: boolean }) =>
        api!.updateMember(requireToken(), id, change),
      createResetCode: (id: string) => api!.createResetCode(requireToken(), id),
      invites: () => api!.invites(requireToken()),
      createInvite: () => api!.createInvite(requireToken()),
      deleteInvite: (code: string) => api!.deleteInvite(requireToken(), code),
      remove: (id: string) => api!.deleteMember(requireToken(), id),
    },
  };
}
