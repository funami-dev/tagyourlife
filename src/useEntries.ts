import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { cleanText, sortEntries, type Entry } from './model';

const PREFIX = 'entries:';
/** One key per UTC month, so a key never depends on the device's time zone. */
const monthKey = (at: number) => PREFIX + new Date(at).toISOString().slice(0, 7);

async function load(): Promise<Entry[]> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
  const byId = new Map<string, Entry>();
  for (const [, json] of await AsyncStorage.multiGet(keys)) {
    for (const entry of JSON.parse(json ?? '[]') as Entry[]) byId.set(entry.id, entry);
  }
  return sortEntries([...byId.values()]);
}

export function useEntries() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [saveFailed, setSaveFailed] = useState(false);
  const current = useRef<Entry[]>([]);
  const unsaved = useRef(new Set<string>());
  const queue = useRef(Promise.resolve());

  useEffect(() => {
    load().then(
      (loaded) => {
        current.current = loaded;
        setEntries(loaded);
        setStatus('ready');
      },
      () => setStatus('failed'),
    );
  }, []);

  /** Writes run one after another; months that failed are retried with the next change. */
  function flush() {
    queue.current = queue.current.then(async () => {
      const keys = [...unsaved.current];
      unsaved.current.clear();
      try {
        await AsyncStorage.multiSet(
          keys.map((key) => [key, JSON.stringify(current.current.filter((e) => monthKey(e.at) === key))]),
        );
        setSaveFailed(false);
      } catch {
        keys.forEach((key) => unsaved.current.add(key));
        setSaveFailed(true);
      }
    });
  }

  function commit(next: Entry[], ...touched: Entry[]) {
    current.current = sortEntries(next);
    setEntries(current.current);
    touched.forEach((e) => unsaved.current.add(monthKey(e.at)));
    flush();
  }

  return {
    entries,
    status,
    saveFailed,
    retrySave: flush,
    add(text: string): Entry {
      const at = Date.now();
      const id = `${at.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const entry = { id, text: cleanText(text), at };
      commit([entry, ...current.current], entry);
      return entry;
    },
    /** Replaces the entry with the same id, or puts a removed one back. */
    put(entry: Entry) {
      const old = current.current.filter((e) => e.id === entry.id);
      commit([entry, ...current.current.filter((e) => e.id !== entry.id)], entry, ...old);
    },
    remove(entry: Entry) {
      commit(current.current.filter((e) => e.id !== entry.id), entry);
    },
  };
}
