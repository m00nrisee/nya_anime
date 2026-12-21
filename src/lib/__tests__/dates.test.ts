import { describe, expect, it } from 'vitest';
import { dayWords, yearTail } from '../format';

describe('даты словами', () => {
  it('текущий год без года, прошлый — «2025 года»', () => {
    expect(yearTail(2026, 2026)).toBe('');
    expect(yearTail(2025, 2026)).toBe(' 2025 года');
    const y = new Date().getFullYear();
    expect(dayWords(`${y}-11-10`)).toBe('10 ноября');
    expect(dayWords(`${y - 1}-11-10`)).toBe(`10 ноября ${y - 1} года`);
  });
});
