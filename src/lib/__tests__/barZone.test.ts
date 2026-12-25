import { describe, expect, it } from 'vitest';
import { inBarZone } from '../../components/PlayerControls';

describe('панель плеера и мышь', () => {
  it('открывается только от нижней части видео', () => {
    expect(inBarZone(100, 497)).toBe(false);
    expect(inBarZone(300, 497)).toBe(false);
    expect(inBarZone(400, 497)).toBe(true);
    expect(inBarZone(500, 813)).toBe(false);
    expect(inBarZone(700, 813)).toBe(true);
  });
});
