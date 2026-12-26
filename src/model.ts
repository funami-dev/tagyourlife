// Pure data logic: no React, no storage. All dates are in the device's time zone.

export type Entry = { id: string; text: string; at: number };
export type Tag = { key: string; text: string; count: number };
export type Range = '7d' | '30d' | '12w' | '12m' | 'all';
export type Bucket = { start: number; end: number; label: string; title: string; count: number };

export const DAY_NAMES = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

const pad = (n: number) => String(n).padStart(2, '0');

export const cleanText = (text: string) => text.trim().replace(/\s+/g, ' ');
export const tagKey = (text: string) => cleanText(text).normalize('NFC').toLowerCase();

export const formatTime = (at: number) => {
  const d = new Date(at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const formatDate = (at: number) => {
  const d = new Date(at);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
};

/** Parses "26.12.2026" and "9:05"; null if that moment does not exist. */
export function parseDateTime(date: string, time: string): number | null {
  const d = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(date.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) return null;
  const [day, month, year, hour, minute] = [d[1], d[2], d[3], t[1], t[2]].map(Number);
  const result = new Date(year, month - 1, day, hour, minute);
  const exists =
    result.getFullYear() === year &&
    result.getMonth() === month - 1 &&
    result.getDate() === day &&
    result.getHours() === hour &&
    result.getMinutes() === minute;
  return exists ? result.getTime() : null;
}

/** Midnight of the day `offset` days away. Calendar arithmetic, so DST is safe. */
export function startOfDay(at: number, offset = 0): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
}

export const sortEntries = (entries: Entry[]) => [...entries].sort((a, b) => b.at - a.at);

/** Tags by frequency. Expects entries newest first: the latest spelling wins, and breaks ties. */
export function countTags(entries: Entry[]): Tag[] {
  const tags = new Map<string, Tag>();
  for (const { text } of entries) {
    const key = tagKey(text);
    const tag = tags.get(key);
    if (tag) tag.count++;
    else tags.set(key, { key, text, count: 1 });
  }
  return [...tags.values()].sort((a, b) => b.count - a.count);
}

export function suggestTags(entries: Entry[], input: string, now: number, limit = 12): Tag[] {
  const query = tagKey(input);
  if (query) {
    return countTags(entries).filter((t) => t.key.includes(query)).slice(0, limit);
  }
  const since = startOfDay(now, -90);
  return countTags(entries.filter((e) => e.at >= since)).slice(0, limit);
}

export function groupByDay(entries: Entry[], now: number) {
  const sections: { title: string; day: number; data: Entry[] }[] = [];
  for (const entry of entries) {
    const day = startOfDay(entry.at);
    const last = sections[sections.length - 1];
    if (last?.day === day) last.data.push(entry);
    else sections.push({ title: dayTitle(day, now), day, data: [entry] });
  }
  return sections;
}

function dayTitle(day: number, now: number): string {
  if (day === startOfDay(now)) return 'Heute';
  if (day === startOfDay(now, -1)) return 'Gestern';
  return `${DAY_NAMES[new Date(day).getDay()]}, ${formatDate(day)}`;
}

/** Empty, gapless buckets covering the range; the last one contains `now`. */
function makeBuckets(range: Range, now: number, first: number): Bucket[] {
  const today = new Date(now);
  const [y, m, d] = [today.getFullYear(), today.getMonth(), today.getDate()];
  const build = (
    n: number,
    startAt: (i: number) => Date,
    describe: (s: Date, end: number) => [label: string, title: string],
  ): Bucket[] =>
    Array.from({ length: n }, (_, i) => {
      const start = startAt(i - n + 1);
      const end = startAt(i - n + 2).getTime();
      const [label, title] = describe(start, end);
      return { start: start.getTime(), end, label, title, count: 0 };
    });
  const short = (s: Date) => `${s.getDate()}.${s.getMonth() + 1}.`;

  const months = (n: number) =>
    build(n, (i) => new Date(y, m + i, 1), (s) => [
      MONTH_NAMES[s.getMonth()],
      `${MONTH_NAMES[s.getMonth()]} ${s.getFullYear()}`,
    ]);

  switch (range) {
    case '7d':
    case '30d':
      return build(range === '7d' ? 7 : 30, (i) => new Date(y, m, d + i), (s) => [
        range === '7d' ? DAY_NAMES[s.getDay()] : short(s),
        `${DAY_NAMES[s.getDay()]}, ${short(s)}`,
      ]);
    case '12w': {
      const monday = d - ((today.getDay() + 6) % 7);
      return build(12, (i) => new Date(y, m, monday + 7 * i), (s, end) => [
        short(s),
        `${short(s)} – ${short(new Date(startOfDay(end, -1)))}`,
      ]);
    }
    case '12m':
      return months(12);
    case 'all': {
      const from = new Date(Math.min(first, now));
      const span = (y - from.getFullYear()) * 12 + m - from.getMonth() + 1;
      if (span <= 24) return months(span);
      return build(y - from.getFullYear() + 1, (i) => new Date(y + i, 0, 1), (s) => [
        String(s.getFullYear()),
        String(s.getFullYear()),
      ]);
    }
  }
}

export type Filter = { query: string; tag: string | null };

export function buildReport(entries: Entry[], range: Range, filter: Filter, now: number) {
  // The time span comes from all entries, so filtering does not change the axis.
  const first = entries.reduce((min, e) => Math.min(min, e.at), now);
  const buckets = makeBuckets(range, now, first);
  const from = buckets[0].start;
  const to = buckets[buckets.length - 1].end;
  const query = tagKey(filter.query);

  const matches = entries.filter((e) => {
    if (e.at < from || e.at >= to) return false;
    const key = tagKey(e.text);
    return filter.tag !== null ? key === filter.tag : key.includes(query);
  });

  const hours = Array.from({ length: 24 }, () => 0);
  const days = new Set<number>();
  for (const { at } of matches) {
    hours[new Date(at).getHours()]++;
    days.add(startOfDay(at));
    buckets.find((b) => at >= b.start && at < b.end)!.count++;
  }
  return { total: matches.length, activeDays: days.size, buckets, hours, tags: countTags(matches) };
}

/** Smallest clean, even axis maximum, so that its half is a whole number too. */
export function niceMax(max: number): number {
  for (let unit = 1; ; unit *= 10) {
    for (const step of [2, 4, 6, 8, 10]) if (step * unit >= max) return step * unit;
  }
}
