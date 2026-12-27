import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBackup, readBackup } from './backup.ts';

const now = new Date(2026, 11, 5).getTime();

test('a backup reads back unchanged', () => {
  const entries = [{ id: 'a', text: 'Schulter „Training“ 💪', at: now }, { id: 'b', text: 'good', at: 0 }];
  const { name, content } = createBackup(entries, now);
  assert.equal(name, 'tagyourlife-2026-12-05.json');
  assert.deepEqual(readBackup(content), entries);
  assert.deepEqual(readBackup('\uFEFF' + content), entries);
});

test('foreign or damaged files are refused as a whole', () => {
  const file = (entries: unknown) => JSON.stringify({ format: 'tagyourlife', version: 1, entries });
  const good = { id: 'a', text: 'x', at: 1 };
  const bad = [null, { ...good, id: '' }, { ...good, text: ' ' }, { ...good, at: 'x' }, { ...good, at: 9e15 }];
  for (const content of ['', 'null', '[]', '{}', file(null), createBackup([good], now).content.slice(0, -5), ...bad.map((b) => file([good, b]))]) {
    assert.equal(readBackup(content), null, content);
  }
});
