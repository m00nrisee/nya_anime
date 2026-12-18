import { describe, expect, it } from 'vitest';
import { dayRuns, evaluate, ACHIEVEMENTS } from '../../shared/achievements';
import { entryMetrics } from './achievements';

describe('achievements', () => {
  it('assigns tiers and the next step without inventing progress', () => {
    const s = evaluate({});
    expect(s.unlocked).toBe(0);
    expect(s.points).toBe(0);
    expect(s.items).toHaveLength(ACHIEVEMENTS.length);
    const f = evaluate({ finisher: 10, longrun: 1, streak: 1000 }).items;
    expect(f.find((i) => i.id === 'finisher')).toMatchObject({ tier: 2, prev: 10, next: 50, goal: 'Досмотреть 50 тайтлов' });
    expect(f.find((i) => i.id === 'longrun')).toMatchObject({ tier: 1, next: 3, goal: 'Досмотреть 3 сериала от 100 серий' });
    expect(f.find((i) => i.id === 'streak')).toMatchObject({ tier: 4, next: null });
    expect(evaluate({ curator: 0 }).items.find((i) => i.id === 'curator')?.goal).toBe('Собрать 1 коллекцию');
    expect(evaluate({ finisher: -5, episodes: Number.NaN }).points).toBe(0);
  });
  it('finds the longest run of days and the busiest day', () => {
    expect(dayRuns([])).toEqual({ streak: 0, binge: 0 });
    expect(dayRuns([{ d: 5, n: 2 }, { d: 3, n: 9 }, { d: 4, n: 1 }, { d: 8, n: 3 }])).toEqual({ streak: 3, binge: 9 });
  });
  it('counts tracker facts, ignoring broken genre JSON', () => {
    const m = entryMetrics([
      { status: 'completed', episode: 220, score: 9, episodes_total: 220, kind: 'ТВ', year: 2002, genres: '["Экшен","Комедия"]' },
      { status: 'completed', episode: 1, score: null, episodes_total: 1, kind: 'п/ф', year: 1995, genres: 'oops' },
      { status: 'watching', episode: 3, score: 7, episodes_total: 12, kind: 'ТВ', year: 2020, genres: '["Драма"]' },
    ]);
    expect(m).toEqual({ finisher: 2, episodes: 224, longrun: 1, movies: 1, classic: 1, critic: 2, genres: 2 });
  });
});

import { pickPersona, summarizeYear } from './personal';
describe('year summary extras', () => {
  it('derives streak, best day, night share and top titles', () => {
    const r = (day: string, episode: number, hour = 20, anime_id = 1) => ({ anime_id, episode, minutes: 24, day, hour, title: 'T' + anime_id, url: 'u' + anime_id, poster: null, score: null, genres: '["Комедия"]' });
    const s = summarizeYear(2026, [r('2026-03-01', 1, 2), r('2026-03-02', 2, 3), r('2026-03-03', 3), r('2026-03-03', 4), r('2026-03-10', 1, 21, 2)], 0);
    expect(s.streak).toBe(3);
    expect(s.bestDay).toEqual({ day: '2026-03-03', episodes: 2 });
    expect(s.night).toBe(2);
    expect(s.top?.map((t) => t.animeId)).toEqual([1, 2]);
    expect(s.persona?.title).toBe('Весельчак');
    expect(summarizeYear(2026, [], 0).persona).toBeNull();
  });
  it('prefers strong habits over genre', () => {
    expect(pickPersona({ episodes: 100, night: 40, streak: 1, best: 2, genre: 'Комедия', titles: 3 }).title).toBe('Ночной зритель');
    expect(pickPersona({ episodes: 100, night: 0, streak: 1, best: 20, genre: null, titles: 3 }).title).toBe('Марафонец');
    expect(pickPersona({ episodes: 5, night: 0, streak: 1, best: 2, genre: null, titles: 1 }).title).toBe('Открытый зритель');
  });
});
