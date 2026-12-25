import { describe, expect, it } from 'vitest';
import { bestQuality } from '../playerQuality';

describe('значок качества', () => {
  it('берёт лучшее качество из адреса серии и не угадывает неизвестное', () => {
    expect(bestQuality('https://example.com/seria/1/abc/720p')).toBe('HD');
    expect(bestQuality('https://example.com/seria/1/abc/1080p?x=1')).toBe('HD');
    expect(bestQuality('https://example.com/seria/1/abc/480p')).toBe('SD');
    expect(bestQuality('https://example.com/seria/1/abc')).toBeNull();
    expect(bestQuality('не адрес')).toBeNull();
  });
});
