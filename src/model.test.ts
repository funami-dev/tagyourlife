import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-ignore -- Node needs the extension
import * as m from './model.ts';

const at = (y: number, mo: number, d: number, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const now = at(2026, 12, 26, 15); // Saturday
let id = 0;
const e = (text: string, time: number) => ({ id: String(id++), text, at: time });
const none = { query: '', tag: null };

test('same text in other case or spacing is one tag; latest spelling wins', () => {
  const tags = m.countTags([e('Good', 3), e('schlecht', 2), e('good', 1)]);
  assert.deepEqual(tags.map((t) => [t.text, t.count]), [['Good', 2], ['schlecht', 1]]);
  assert.equal(m.tagKey('  Schulter   Training '), 'schulter training');
});

test('suggestions: recent when empty, all history when typing', () => {
  const entries = [e('good', now), e('Schulter Training', at(2025, 1, 1))];
  assert.deepEqual(m.suggestTags(entries, '', now).map((t) => t.text), ['good']);
  assert.deepEqual(m.suggestTags(entries, 'TRAIN', now).map((t) => t.text), ['Schulter Training']);
});

test('parses only moments that exist', () => {
  assert.equal(m.parseDateTime('26.12.2026', '9:05'), at(2026, 12, 26, 9, 5));
  for (const [d, t] of [['31.02.2026', '10:00'], ['1.1.2026', '24:00'], ['x', '10:00'], ['1.1.26', '10:00']]) {
    assert.equal(m.parseDateTime(d, t), null);
  }
});

test('groups by day', () => {
  const s = m.groupByDay([e('a', now), e('b', at(2026, 12, 26, 0)), e('c', at(2026, 12, 25, 23, 59)), e('d', at(2026, 12, 1))], now);
  assert.deepEqual(s.map((x) => [x.title, x.data.length]), [['Heute', 2], ['Gestern', 1], ['Di, 01.12.2026', 1]]);
});

test('7 days: edges, hours, active days', () => {
  const entries = [e('a', now), e('a', at(2026, 12, 20, 0)), e('b', at(2026, 12, 20, 23, 59)), e('a', at(2026, 12, 19, 23, 59))];
  const r = m.buildReport(entries, '7d', none, now);
  assert.equal(r.total, 3);
  assert.equal(r.activeDays, 2);
  assert.deepEqual(r.buckets.map((b) => b.count), [2, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual([r.hours[0], r.hours[15], r.hours[23]], [1, 1, 1]);
});

test('filters: substring and exact tag', () => {
  const entries = [e('good', now), e('not good', now), e('schlecht', now)];
  assert.equal(m.buildReport(entries, '7d', { query: 'GOOD', tag: null }, now).total, 2);
  assert.equal(m.buildReport(entries, '7d', { query: '', tag: 'good' }, now).total, 1);
});

test('buckets are gapless in every range, across DST', () => {
  for (const when of [now, at(2026, 3, 30), at(2026, 10, 26), at(2024, 2, 29)]) {
    for (const range of ['7d', '30d', '12w', '12m', 'all'] as const) {
      const { buckets, total } = m.buildReport([e('a', when)], range, none, when);
      assert.equal(total, 1);
      assert.equal(buckets.at(-1)!.count, 1);
      buckets.slice(1).forEach((b, i) => assert.equal(b.start, buckets[i].end));
    }
  }
});

test('weeks start on Monday; "all" switches from months to years', () => {
  assert.equal(m.buildReport([], '12w', none, now).buckets.at(-1)!.title, '21.12. – 27.12.');
  assert.equal(m.buildReport([], 'all', none, now).buckets.length, 1);
  assert.equal(m.buildReport([e('a', at(2025, 1, 1))], 'all', none, now).buckets.length, 24);
  assert.deepEqual(m.buildReport([e('a', at(2024, 12, 31))], 'all', none, now).buckets.map((b) => b.label), ['2024', '2025', '2026']);
});

test('axis maximum', () => {
  assert.deepEqual([0, 1, 3, 9, 11, 81, 150].map(m.niceMax), [2, 2, 4, 10, 20, 100, 200]);
});
