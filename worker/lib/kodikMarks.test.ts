import { beforeEach, describe, expect, it } from 'vitest';
import { createD1 } from '../test/d1';
import { readKodikHistory, writeKodikCredit, writeManualMark } from './kodikProgressStore';
import { planKodikProgress } from './kodikProgressPlan';
import { writeEpisodeMark } from './kodikEpisodeMarks';

let D1: ReturnType<typeof createD1>, env: any, user = 0;
const anime = { id: 107, url: 'a', title: 'Т', poster: null, episodes: { count: 5, aired: 5 }, durationMin: 24, genres: [], kind: 'ТВ', kindAlias: 'tv', statusAlias: 'released', year: 2016 } as any;
const entry = () => D1.db.prepare('SELECT episode, status FROM entries WHERE user_id = ?').get(user) as any;
const log = () => (D1.db.prepare('SELECT episode, kodik_kind AS k, kodik_seconds AS s FROM watch_log WHERE user_id = ? ORDER BY episode').all(user) as any[]).map((r) => [r.episode, r.k, r.s]);
const play = async (episode: number) => {
  const h = await readKodikHistory(env, user, 107);
  const plan = planKodikProgress([{ episode, kind: 'played', duration: 1400, position: 1400, ended: true, played: [[0, 1200]] }], { ...h, aired: 5, markers: [], nominalSeconds: 1440, skipTimes: new Map() });
  if (plan.state !== 'ready') throw new Error('plan');
  for (const row of plan.rows) await writeKodikCredit(env, user, anime, 5, row);
};
beforeEach(() => {
  D1 = createD1(); env = { DB: D1 };
  user = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES ('u', 'u', 'x', 'x', 'user', 1)").run().lastInsertRowid);
});

describe('отметка глазом и список тайтла', () => {
  it('двигает список, а настоящий просмотр заменяет отметку своим временем', async () => {
    expect(await writeManualMark(env, user, anime, 5, 1, true)).toEqual({ contiguous: 1 });
    expect(entry()).toMatchObject({ episode: 1, status: 'watching' });
    await play(1);
    expect(log()).toEqual([[1, 'played', 1200]]);
    expect(entry().episode).toBe(1);
  });
  it('старые отметки закрывают дыру при следующей серии', async () => {
    await play(1); await play(4);
    await writeEpisodeMark(env, user, 107, 2, true); await writeEpisodeMark(env, user, 107, 3, true);
    expect(entry().episode).toBe(1);
    await play(5);
    expect(entry()).toMatchObject({ episode: 5, status: 'completed' });
    expect(log().map((r) => r[1])).toEqual(['played', 'mark', 'mark', 'played', 'played']);
  });
  it('снятая отметка возвращает список назад, но не трогает просмотренное', async () => {
    await play(1); await writeManualMark(env, user, anime, 5, 2, true);
    expect(await writeManualMark(env, user, anime, 5, 2, false)).toEqual({ contiguous: 1 });
    await writeManualMark(env, user, anime, 5, 1, false);
    expect(log()).toEqual([[1, 'played', 1200]]);
    expect(entry().episode).toBe(1);
  });
  it('отметка вперёд не засчитывает пропущенные серии', async () => {
    await writeManualMark(env, user, anime, 5, 4, true); await writeManualMark(env, user, anime, 5, 4, true);
    expect(entry().episode).toBe(0);
    expect(log()).toEqual([[4, 'mark', null]]);
  });
});
