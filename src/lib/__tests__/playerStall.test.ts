import { describe, expect, it } from 'vitest';
import { nextRestart, restartCount, shouldRestart, silentAfterOnline, stallWait } from '../playerStall';

describe('перезапуск застрявшего видео', () => {
  it('ждёт обычную подгрузку, сеть и открытую вкладку', () => {
    expect(shouldRestart(19, 0, true, true)).toBe(false);
    expect(shouldRestart(20, 0, true, true)).toBe(true);
    expect(shouldRestart(300, 0, false, true)).toBe(false);
    expect(shouldRestart(300, 0, true, false)).toBe(false);
  });
  it('каждый раз ждёт дольше и после трёх попыток останавливается', () => {
    expect(shouldRestart(44, 1, true, true)).toBe(false);
    expect(shouldRestart(45, 1, true, true)).toBe(true);
    expect(stallWait(3)).toBeNull();
    expect(shouldRestart(9999, 3, true, true)).toBe(false);
  });
  it('после возвращения сети даёт источнику шесть секунд', () => {
    expect(silentAfterOnline(3, 0)).toBe(14);
    expect(silentAfterOnline(200, 0)).toBe(200);
  });
  it('попытки на одном месте складываются, после минуты просмотра забываются', () => {
    let r = nextRestart({ count: 0, position: -1000 }, 500);
    expect(r).toEqual({ count: 1, position: 500 });
    r = nextRestart(r, 520);
    expect(r.count).toBe(2);
    expect(restartCount(r, 530)).toBe(2);
    expect(restartCount(r, 600)).toBe(0);
    expect(nextRestart(r, 600).count).toBe(1);
  });
});
