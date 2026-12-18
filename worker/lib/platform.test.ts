import { describe, expect, it } from 'vitest';
import { validateBackupHistory } from './backupHistory';
import { advanceThrough, bucketKey, dayOf, decodeCursor, encodeCursor, parseDay, summarizePeriod, validateFillerSkip, weekKey } from './history';
import { nameKey, validateOrder } from './collections';
import { band, communityCard, mergeRecommendations, COMMUNITY_MIN, type CommunityRow } from './recommend';
import { backoff, classify, digestText, localHour, plan, skipReason, type QueueRow } from './notifyQueue';
import { summarizeYear } from './personal';

const at = (day: string, hour = 12) => parseDay(day)! + hour * 3600;

describe('BACKEND-002 history helpers', () => {
  it('parses Tashkent days strictly', () => {
    expect(parseDay('2026-12-18')).toBe(Date.UTC(2026, 11, 18) / 1000 - 18000);
    for (const bad of ['2026-02-30', '2026-1-01', 'x', null, '1999-01-01']) expect(parseDay(bad)).toBeNull();
    expect(dayOf(parseDay('2026-12-18')!)).toBe('2026-12-18');
    expect(dayOf(parseDay('2026-12-18')! - 1)).toBe('2026-12-17');
  });
  it('builds week and month keys', () => {
    expect(weekKey('2026-12-20')).toBe('2026-12-14'); // воскресенье → понедельник
    expect(weekKey('2026-12-14')).toBe('2026-12-14');
    expect(bucketKey('2026-12-20', 'month')).toBe('2026-12');
  });
  it('round-trips cursors and rejects garbage', () => {
    expect(decodeCursor(encodeCursor(123, 45))).toEqual({ at: 123, id: 45 });
    expect(decodeCursor(null)).toBeNull();
    expect(decodeCursor('1;DROP')).toBeUndefined();
  });
  it('separates "no data" from zero', () => {
    const none = summarizePeriod({ from: '2026-01-01', to: '2026-01-07', bucket: 'day', since: null, rows: [], completed: 0, genres: new Map() });
    expect(none.coverage).toBe('none');
    expect(none.episodes).toBeNull();
    expect(none.series).toHaveLength(7);
    expect(none.series.every((p) => p.episodes === null)).toBe(true);
    const before = summarizePeriod({ from: '2026-01-01', to: '2026-01-07', bucket: 'day', since: at('2026-03-01'), rows: [], completed: 0, genres: new Map() });
    expect(before.coverage).toBe('none');
    const empty = summarizePeriod({ from: '2026-04-01', to: '2026-04-03', bucket: 'day', since: at('2026-03-01'), rows: [], completed: 0, genres: new Map() });
    expect(empty.coverage).toBe('full');
    expect(empty.episodes).toBe(0);
    expect(empty.series.map((p) => p.episodes)).toEqual([0, 0, 0]);
  });
  it('counts partial periods, fillers and genres', () => {
    const s = summarizePeriod({
      from: '2026-02-27', to: '2026-03-03', bucket: 'day', since: at('2026-03-01'), completed: 1,
      genres: new Map([[1, '["Экшен","Сёнэн"]'], [2, '["Драма"]']]),
      rows: [
        { anime_id: 1, episode: 1, at: at('2026-03-01'), minutes: 24, filler: 0 },
        { anime_id: 1, episode: 2, at: at('2026-03-02'), minutes: 24, filler: 1 },
        { anime_id: 2, episode: 1, at: at('2026-03-02'), minutes: 0, filler: 1 },
        { anime_id: 2, episode: 0, at: at('2026-03-02'), minutes: 24, filler: 0 },
      ],
    });
    expect(s.coverage).toBe('partial');
    expect(s.series.map((p) => p.episodes)).toEqual([null, null, 1, 2, 0]);
    expect([s.episodes, s.minutes, s.skippedFillers, s.titles, s.activeDays, s.completed]).toEqual([3, 48, 2, 2, 2, 1]);
    expect(s.genres).toEqual([{ name: 'Драма', count: 1 }, { name: 'Экшен', count: 1 }]);
  });
  it('groups weeks and months without gaps', () => {
    const s = summarizePeriod({ from: '2026-01-01', to: '2026-03-31', bucket: 'month', since: at('2025-01-01'), rows: [], completed: 0, genres: new Map() });
    expect(s.series.map((p) => p.key)).toEqual(['2026-01', '2026-02', '2026-03']);
    const w = summarizePeriod({ from: '2026-12-16', to: '2026-12-29', bucket: 'week', since: at('2025-01-01'), rows: [], completed: 0, genres: new Map() });
    expect(w.series.map((p) => p.key)).toEqual(['2026-12-14', '2026-12-21', '2026-12-28']);
  });
  it('accepts only known full fillers that are not yet counted', () => {
    const fillers = [{ ep: 5, kind: 'filler' }, { ep: 6, kind: 'filler' }, { ep: 7, kind: 'recap' }];
    expect(validateFillerSkip([6, 5, 5], fillers, new Set([6]), 10)).toEqual({ episodes: [5] });
    expect(validateFillerSkip([7], fillers, new Set(), 10)).toEqual({ error: 'Не филлеры по гайду: 7' });
    expect(validateFillerSkip([], fillers, new Set(), 10)).toHaveProperty('error');
    expect(validateFillerSkip([1.5], fillers, new Set(), 10)).toHaveProperty('error');
    expect(validateFillerSkip('5', fillers, new Set(), 10)).toHaveProperty('error');
  });
  it('advances the tracker only through a contiguous skipped block', () => {
    expect(advanceThrough(4, new Set([5, 6, 8]))).toBe(6);
    expect(advanceThrough(3, new Set([5, 6]))).toBe(3);
  });
  it('wrapped reports skipped fillers only when the year has history', () => {
    const row = { anime_id: 1, episode: 1, minutes: 24, day: '2026-03-01', title: 'A', url: 'a', poster: null, score: null, genres: null };
    expect(summarizeYear(2026, [], 0).skippedFillers).toBeNull();
    expect(summarizeYear(2026, [row, { ...row, episode: 2, filler: 1 }], 0).skippedFillers).toBe(1);
  });
  it('backup keeps filler skips; zero minutes only for skipped fillers', () => {
    const row = { anime_id: 1, episode: 2, minutes: 0, at: 100 };
    expect(validateBackupHistory([{ ...row, filler_skipped: 1 }], 1000)).toEqual([{ ...row, filler_skipped: 1 }]);
    expect(validateBackupHistory([row], 1000)).toBeNull();
    expect(validateBackupHistory([{ ...row, minutes: 24, filler_skipped: 2 }], 1000)).toBeNull();
  });
});

describe('BACKEND-003 collection helpers', () => {
  it('normalizes Cyrillic names for uniqueness', () => {
    expect(nameKey('  Любимое   АНИМЕ ')).toBe(nameKey('любимое аниме'));
  });
  it('accepts only an exact permutation', () => {
    expect(validateOrder([3, 1, 2], [1, 2, 3])).toEqual([3, 1, 2]);
    expect(validateOrder([1, 1, 2], [1, 2, 3])).toBeNull();
    expect(validateOrder([1, 2], [1, 2, 3])).toBeNull();
    expect(validateOrder([1, 2, 4], [1, 2, 3])).toBeNull();
    expect(validateOrder('1,2,3', [1, 2, 3])).toBeNull();
  });
});

const card = (id: number, genres = ['Драма']) => ({ id, url: '/a' + id, title: 'T' + id, poster: null, year: null, kind: null, kindAlias: null, status: null, statusAlias: null, rating: 8, genres, episodes: null });
const crow = (id: number, n: number, extra: Partial<CommunityRow> = {}): CommunityRow => ({ anime_id: id, n, title: 'C' + id, url: '/c' + id, poster: null, genres: '["Драма"]', kind: null, year: null, episodes_total: 12, episodes_aired: 12, ...extra });

describe('BACKEND-004 recommendations', () => {
  it('bands counts so individuals are not revealed', () => {
    expect([band(5), band(9), band(10), band(30)]).toEqual(['5+', '5+', '10+', '25+']);
  });
  it('drops small samples, excluded and banned titles; interleaves; never duplicates', () => {
    const personal = [1, 2, 3, 4].map((id) => ({ anime: card(id), reason: id === 1 ? 'Твои любимые жанры: Драма' : 'Высокий рейтинг в каталоге' }));
    const out = mergeRecommendations(personal, [crow(10, 7), crow(11, COMMUNITY_MIN - 1), crow(12, 12), crow(2, 6), crow(13, 9, { genres: '["Хентай"]' }), crow(14, 8)], new Set([12]));
    const ids = out.map((o) => o.anime.id);
    expect(ids).not.toContain(11);
    expect(ids).not.toContain(12);
    expect(ids).not.toContain(13);
    expect(new Set(ids).size).toBe(ids.length);
    expect(out[0].signals).toEqual(['community']);
    expect(out[0].reason).toContain('5+');
    expect(out.find((o) => o.anime.id === 2)!.signals).toEqual(['community', 'rating']);
    expect(out.find((o) => o.anime.id === 1)!.signals).toEqual(['genres']);
    expect(out.every((o) => !/C\d+@|user|login/.test(o.reason))).toBe(true);
  });
  it('falls back to personal list when there is no community data', () => {
    const personal = [1, 2].map((id) => ({ anime: card(id), reason: 'Высокий рейтинг в каталоге' }));
    expect(mergeRecommendations(personal, [], new Set()).map((o) => o.anime.id)).toEqual([1, 2]);
  });
  it('builds a card only from catalog fields', () => {
    expect(communityCard(crow(1, 5, { url: null }))).toBeNull();
    expect(Object.keys(communityCard(crow(1, 5))!)).not.toContain('score');
  });
});

describe('BACKEND-005 notification queue', () => {
  const base = { user_id: 1, anime_id: 2, q_episode: 5, attempts: 0, tg_chat_id: 99, notify_episodes: 1, notify_mode: 'instant', notify_hour: 20, notify_digest_day: null, has_entry: 1, hidden: 0, status: 'watching', episode: 3, notify: 1 } as unknown as QueueRow;
  it('skips when no longer needed', () => {
    expect(skipReason(base)).toBeNull();
    expect(skipReason({ ...base, tg_chat_id: null })).toBe('telegram');
    expect(skipReason({ ...base, notify_episodes: 0 })).toBe('disabled');
    expect(skipReason({ ...base, notify: 0 })).toBe('entry');
    expect(skipReason({ ...base, status: 'dropped' })).toBe('entry');
    expect(skipReason({ ...base, has_entry: 0 })).toBe('entry');
    expect(skipReason({ ...base, hidden: 1 })).toBe('hidden');
    expect(skipReason({ ...base, episode: 5 })).toBe('watched');
  });
  it('classifies Telegram answers; blocked bot is not retried', () => {
    expect(classify({ ok: true })).toEqual({ ok: true });
    expect(classify({ ok: false, error_code: 403 })).toEqual({ ok: false, fatal: true, code: 403 });
    expect(classify({ ok: false, error_code: 429 })).toEqual({ ok: false, fatal: false, code: 429 });
    expect(classify(null)).toEqual({ ok: false, fatal: false, code: 0 });
    expect([backoff(1), backoff(2)]).toEqual([600, 1200]);
  });
  it('sends daily digest once in the chosen Tashkent hour', () => {
    const t = parseDay('2026-12-18')! + 20 * 3600 + 60;
    expect(localHour(t)).toBe(20);
    expect(plan('instant', 20, null, t)).toBe('instant');
    expect(plan('daily', 20, null, t)).toBe('digest');
    expect(plan('daily', 20, '2026-12-18', t)).toBe('wait');
    expect(plan('daily', 9, null, t)).toBe('wait');
  });
  it('escapes titles in the digest and caps its length', () => {
    const text = digestText(Array.from({ length: 17 }, (_, i) => ({ title: i ? 'T' + i : '<b>x</b>&', episode: i + 1 })));
    expect(text).toContain('&lt;b&gt;x&lt;/b&gt;&amp;');
    expect(text).toContain('и ещё 2');
  });
});
