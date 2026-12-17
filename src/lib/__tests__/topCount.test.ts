import { describe, expect, it } from 'vitest';
import { isValidCount, shortfallText, topBuildBody } from '../topCount';

describe('count топа', () => {
  it('Авто не передаёт count', () => {
    expect(topBuildBody({ prompt: 'топ-10' }, 'auto')).toEqual({ prompt: 'топ-10' });
  });
  it('явный выбор передаётся', () => {
    expect(topBuildBody({ prompt: 'x', rebuild: true }, 10)).toEqual({ prompt: 'x', rebuild: true, count: 10 });
  });
  it('недопустимое значение не уходит на сервер', () => {
    expect(topBuildBody({ prompt: 'x' }, 0)).toEqual({ prompt: 'x' });
    expect(topBuildBody({ prompt: 'x' }, 51)).toEqual({ prompt: 'x' });
    expect(isValidCount(2.5)).toBe(false);
  });
  it('нехватка результатов', () => {
    expect(shortfallText(7, 10)).toContain('7 из 10');
    expect(shortfallText(10, 10)).toBeNull();
    expect(shortfallText(5, undefined)).toBeNull();
  });
});
