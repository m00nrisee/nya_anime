import { describe, expect, it } from 'vitest';
import { bucketFor, dayLabel, fillersAhead, groupByDay, moveId, orNoData, presetRange, rangeText, shiftDay, signalLabel, todayTashkent, validRange } from '../platform';

import { setZone } from '../zone';

const NOW = Date.UTC(2026, 11, 18, 21, 0); // 19 декабря 02:00 по Ташкенту
setZone('Asia/Tashkent');

describe('периоды статистики', () => {
  it('сегодня считается в поясе пользователя', () => {
    expect(todayTashkent(NOW)).toBe('2026-12-19');
    setZone('Europe/Moscow');
    expect(todayTashkent(NOW)).toBe('2026-12-19'); // 00:00 по Москве
    setZone('Europe/London');
    expect(todayTashkent(NOW)).toBe('2026-12-18');
    setZone('Asia/Tashkent');
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('пресеты укладываются в лимиты сервера', () => {
    expect(presetRange('7d', NOW)).toEqual({ from: '2026-12-13', to: '2026-12-19', bucket: 'day' });
    expect(presetRange('90d', NOW).bucket).toBe('week');
    expect(presetRange('year', NOW)).toEqual({ from: '2026-01-01', to: '2026-12-19', bucket: 'month' });
    expect(bucketFor('2026-01-01', '2026-02-15')).toBe('day');
    expect(bucketFor('2026-01-01', '2026-12-31')).toBe('week');
    expect(bucketFor('2020-01-01', '2026-12-31')).toBe('month');
  });
  it('проверка своего периода', () => {
    expect(validRange('2026-02-01', '2026-01-01')).toBe('Начало позже конца');
    expect(validRange('', '2026-01-01')).toBe('Укажи обе даты');
    expect(validRange('2026-01-01', '2026-01-01')).toBeNull();
  });
  it('null — нет данных, ноль — ноль', () => {
    expect(orNoData(null)).toBe('нет данных');
    expect(orNoData(0)).toBe(0);
  });
});

describe('история', () => {
  it('группирует по дням в исходном порядке', () => {
    const g = groupByDay([{ day: 'b', n: 1 }, { day: 'b', n: 2 }, { day: 'a', n: 3 }]);
    expect(g.map((x) => [x.day, x.items.length])).toEqual([['b', 2], ['a', 1]]);
  });
  it('подписи дней', () => {
    const t = todayTashkent();
    expect(dayLabel(t)).toBe('Сегодня');
    expect(dayLabel(shiftDay(t, -1))).toBe('Вчера');
  });
});

describe('пропуск филлеров', () => {
  const guide = { fillers: [{ ep: 5, kind: 'filler' as const }, { ep: 6, kind: 'filler' as const }, { ep: 7, kind: 'recap' as const }, { ep: 9, kind: 'filler' as const }] };
  it('берёт только непрерывный блок полных филлеров сразу после текущей серии', () => {
    expect(fillersAhead(guide, 4, 20)).toEqual([5, 6]);
    expect(fillersAhead(guide, 3, 20)).toEqual([]);
    expect(fillersAhead(guide, 6, 20)).toEqual([]);
    expect(fillersAhead(guide, 8, 20)).toEqual([9]);
    expect(fillersAhead(guide, 4, 5)).toEqual([5]);
  });
  it('текст диапазона', () => {
    expect(rangeText([9])).toBe('9-ю серию');
    expect(rangeText([5, 6])).toBe('серии 5–6');
  });
});

describe('коллекции и рекомендации', () => {
  it('перемещение не выходит за края', () => {
    expect(moveId([1, 2, 3], 2, -1)).toEqual([2, 1, 3]);
    expect(moveId([1, 2, 3], 1, -1)).toEqual([1, 2, 3]);
    expect(moveId([1, 2, 3], 3, 1)).toEqual([1, 2, 3]);
  });
  it('метка общего сигнала', () => {
    expect(signalLabel({ signals: ['community', 'genres'] })).toBe('Похожие зрители');
    expect(signalLabel({ signals: ['genres'] })).toBeNull();
  });
});
