import { describe, expect, it } from 'vitest';
import { findTimecodes } from './communityPlus';

describe('таймкоды в тексте', () => {
  it('находит мм:сс и ч:мм:сс в пределах длительности серии', () => {
    expect(findTimecodes('на 20:12 и потом 3:05', 24 * 60)).toEqual([{ start: 3, end: 8, sec: 1212 }, { start: 17, end: 21, sec: 185 }]);
    expect(findTimecodes('с 1:02:03 начинается', 2 * 3600).map((m) => m.sec)).toEqual([3723]);
  });
  it('не считает таймкодом время длиннее серии, даты, счёт и дроби', () => {
    expect(findTimecodes('встретимся в 30:40', 24 * 60)).toEqual([]);
    expect(findTimecodes('счёт 2:1, дата 12.03.2026 10:5, версия 1.20:30', 1440)).toEqual([]);
    expect(findTimecodes('12:345 и 00:00', 1440)).toEqual([]);
  });
  it('без длительности — до часа', () => {
    expect(findTimecodes('45:10', 0).map((m) => m.sec)).toEqual([2710]);
    expect(findTimecodes('75:10', 0)).toEqual([]);
  });
});
