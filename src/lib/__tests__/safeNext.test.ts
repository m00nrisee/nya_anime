import { describe, expect, it } from 'vitest';
import { safeNext } from '../safeNext';

describe('safeNext: возврат после входа только на свой сайт', () => {
  it('пропускает страницы сайта', () => {
    expect(safeNext('/catalog')).toBe('/catalog');
    expect(safeNext('/anime/x?y=1#comments')).toBe('/anime/x?y=1#comments');
  });
  it('отбрасывает чужие адреса', () => {
    for (const v of ['//evil.example', '/\\evil.example', '\\\\evil.example', 'https://evil.example', 'javascript:alert(1)', '/\tevil', '', null, undefined])
      expect(safeNext(v as string | null)).toBe('/');
  });
});
