import { cleanText, formatDate, type Entry } from './model.ts';

const FORMAT = 'tagyourlife';

export function createBackup(entries: Entry[], now: number): { name: string; content: string } {
  const list = entries.map(({ id, text, at }) => ({ id, text, at, time: new Date(at).toISOString() }));
  return {
    name: `tagyourlife-${formatDate(now).split('.').reverse().join('-')}.json`,
    content: JSON.stringify({ format: FORMAT, version: 1, entries: list }, null, 1),
  };
}

/** The entries of a backup, or null if the file is not a complete, valid one. */
export function readBackup(content: string): Entry[] | null {
  let file: { format?: unknown; version?: unknown; entries?: unknown } | null;
  try {
    file = JSON.parse(content.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (file?.format !== FORMAT || file.version !== 1 || !Array.isArray(file.entries)) return null;
  const entries: Entry[] = [];
  for (const item of file.entries as (Partial<Entry> | null)[]) {
    const { id, text, at } = item ?? {};
    if (typeof id !== 'string' || !id || id.length > 64) return null;
    if (typeof text !== 'string' || !cleanText(text) || text.length > 1000) return null;
    if (typeof at !== 'number' || !Number.isSafeInteger(at) || at < 0 || at > 8.64e15) return null;
    entries.push({ id, text: cleanText(text), at });
  }
  return entries;
}
