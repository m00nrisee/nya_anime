import { describe, expect, it } from 'vitest';
import { catchUp, forecastAt, isNight, nightKey, pacePerDay } from './trackerPlan';

const DAY = 86400, NOW = 1_800_000_000;
describe('трекер+: темп и планы', () => {
  it('темп и прогноз', () => {
    expect(pacePerDay(28)).toBe(2);
    expect(pacePerDay(0)).toBe(0);
    expect(forecastAt(10, 2, NOW)).toBe(NOW + 5 * DAY);
    expect(forecastAt(3, 2, NOW)).toBe(NOW + 2 * DAY);
    expect(forecastAt(0, 0, NOW)).toBe(NOW);
    expect(forecastAt(5, 0, NOW)).toBeNull();
  });
  it('догнать онгоинг к финалу', () => {
    // вышло 8 из 12, посмотрено 2, следующая через 3 дня → финал через 3 + 21 день
    const c = catchUp({ episode: 2, aired: 8, total: 12, nextAt: NOW + 3 * DAY, now: NOW })!;
    expect(c.behind).toBe(6);
    expect(c.finaleAt).toBe(NOW + 24 * DAY);
    expect(c.days).toBe(24);
    expect(c.perDay).toBe(1);
    expect(c.perWeek).toBe(2);
    expect(catchUp({ episode: 8, aired: 8, total: 12, nextAt: NOW + DAY, now: NOW })).toBeNull();
    expect(catchUp({ episode: 1, aired: 12, total: 12, nextAt: null, now: NOW })).toBeNull();
    expect(catchUp({ episode: 0, aired: 20, total: 24, nextAt: NOW + DAY, now: NOW })!.perDay).toBe(1);
    expect(catchUp({ episode: 0, aired: 20, total: 21, nextAt: NOW + DAY, now: NOW })!.perDay).toBe(20);
  });
  it('ночь и ключ ночи', () => {
    expect(isNight(new Date(2026, 0, 1, 23, 30))).toBe(true);
    expect(isNight(new Date(2026, 0, 2, 3, 0))).toBe(true);
    expect(isNight(new Date(2026, 0, 2, 12, 0))).toBe(false);
    expect(nightKey(new Date(2026, 0, 2, 3, 0))).toBe(nightKey(new Date(2026, 0, 1, 23, 30)));
  });
});
