import { describe, expect, it } from 'vitest';
import { guideState, listIncomplete, listVisible, partialText, retryText } from '../guideStatus';

describe('guideState', () => {
  it('готовый гайд с арками', () => {
    expect(guideState({ arcs: [1] }, true)).toEqual({ kind: 'ready' });
  });
  it('нет арок и нет флагов — это не сбой', () => {
    expect(guideState({ arcs: [] }, true)).toEqual({ kind: 'none' });
  });
  it('гость при aiPending видит приглашение войти', () => {
    expect(guideState({ arcs: [], aiPending: true }, false)).toEqual({ kind: 'guest-pending' });
  });
  it('incomplete без missing — сервер не уточнил, чего нет', () => {
    expect(guideState({ arcs: [], incomplete: true }, true)).toEqual({ kind: 'partial', missing: null, retryAfter: null });
  });
  it('incomplete с арками, но без филлеров', () => {
    expect(guideState({ arcs: [1], incomplete: true, missing: ['fillers'], retryAfter: 100 }, true)).toEqual({ kind: 'partial', missing: ['fillers'], retryAfter: 100 });
  });
  it('неизвестные значения missing отбрасываются', () => {
    expect(guideState({ arcs: [], incomplete: true, missing: ['x' as any] }, true)).toMatchObject({ missing: null });
  });
  it('вошедший при aiPending видит частичное состояние', () => {
    expect(guideState({ arcs: [], aiPending: true }, true).kind).toBe('partial');
  });
});

describe('тексты', () => {
  it('partialText перечисляет недостающее', () => {
    expect(partialText(['arcs', 'fillers'])).toContain('деление на арки и список филлеров');
    expect(partialText(null)).toContain('Часть данных');
  });
  it('не обвиняет ИИ при отсутствии только филлеров', () => {
    expect(partialText(['fillers'])).not.toContain('ИИ');
    expect(partialText(['fillers'])).toContain('источников филлеров');
  });
  it('retryText', () => {
    expect(retryText(null, 0)).toBeNull();
    expect(retryText(100, 200)).toContain('при следующем открытии');
    expect(retryText(1000 + 600, 1000)).toContain('10 мин');
    expect(retryText(3 * 3600, 0)).toContain('3 ч');
  });
});

describe('список гайдов', () => {
  const base = { title: 'T', url: 'u', arcs: 0, fillers: 0, source: 'auto' };
  it('пустой авто-гайд без флагов скрыт', () => {
    expect(listVisible(base)).toBe(false);
  });
  it('неполный гайд показывается и помечается', () => {
    expect(listVisible({ ...base, incomplete: true })).toBe(true);
    expect(listIncomplete({ ...base, incomplete: true })).toBe(true);
  });
  it('архивный гайд показывается всегда', () => {
    expect(listVisible({ ...base, source: 'archive' })).toBe(true);
  });
  it('без названия или ссылки скрыт', () => {
    expect(listVisible({ ...base, arcs: 3, url: null })).toBe(false);
  });
});

describe('порядок просмотра и 409', () => {
  const base = { title: 'T', url: 'u', arcs: 0, fillers: 0, source: 'auto' };
  it('гайд только с порядком просмотра виден', () => {
    expect(listVisible({ ...base, order: 4 })).toBe(true);
  });
  it('порядок из одной части (только сам тайтл) не делает гайд', () => {
    expect(listVisible({ ...base, order: 1 })).toBe(false);
  });
  it('isBusy только для 409', async () => {
    const { isBusy } = await import('../guideStatus');
    expect(isBusy(409)).toBe(true);
    expect(isBusy(500)).toBe(false);
    expect(isBusy(null)).toBe(false);
  });
});
