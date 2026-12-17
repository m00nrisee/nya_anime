import { describe, expect, it } from 'vitest';
import { resolveTopCount, savedTopCount, rulesToChips } from './ai';

describe('requested top count', () => {
  it('recognizes Russian and English top prompts', () => {
    expect(resolveTopCount(undefined, 'Топ-10 фэнтези-аниме, до 24 серий')).toBe(10);
    expect(resolveTopCount(undefined, 'TOP 15 fantasy')).toBe(15);
    expect(resolveTopCount(undefined, 'Подбери 7 аниме')).toBe(7);
  });
  it('prioritizes explicit count', () => {
    expect(resolveTopCount(5, 'Топ-10')).toBe(5);
  });
  it('defaults to 20 without treating episode counts as item counts', () => {
    expect(resolveTopCount(undefined, 'Фэнтези до 24 серий')).toBe(20);
  });
  it('preserves previous count unless a new count is requested', () => {
    expect(resolveTopCount(undefined, 'Фэнтези', 10)).toBe(10);
    expect(resolveTopCount(undefined, 'Топ-15', 10)).toBe(15);
  });
  it('rejects invalid explicit counts', () => {
    for (const value of [0, 51, 2.5, '10', null, NaN]) {
      expect(() => resolveTopCount(value, '')).toThrow();
    }
  });
  it('bounds counts extracted from free text', () => {
    expect(resolveTopCount(undefined, 'Топ-100')).toBe(50);
  });
  it('persists count in backward-compatible rule chips', () => {
    expect(savedTopCount(rulesToChips({ count: 10 }))).toBe(10);
    expect(savedTopCount(['Без просмотренного'])).toBeUndefined();
    expect(savedTopCount(['Количество: 51'])).toBeUndefined();
  });
});
