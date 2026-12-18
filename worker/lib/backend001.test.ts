import { describe, expect, it } from 'vitest';
import { body } from './http';
import { normalizeQuery, searchName } from './social';

const post = (b: string, headers: Record<string, string> = {}) => new Request('https://example.test', { method: 'POST', body: b, headers });

describe('BACKEND-001: тело запроса', () => {
  it('сообщает, что нужен объект, а не массив', async () => {
    await expect(body(post('[1,2]'))).rejects.toMatchObject({ status: 400, message: 'Ожидался JSON-объект' });
  });
  it('битый JSON — 400', async () => {
    await expect(body(post('{"a":'))).rejects.toMatchObject({ status: 400, message: 'Ожидался JSON' });
  });
  it('превышение предела — 413 и по заголовку, и по факту', async () => {
    await expect(body(post('{}', { 'content-length': '999999' }), 1000)).rejects.toMatchObject({ status: 413 });
    await expect(body(post(JSON.stringify({ s: 'я'.repeat(600) })), 1000)).rejects.toMatchObject({ status: 413 });
  });
  it('в пределах лимита принимается', async () => {
    expect(await body(post('{"x":1}'), 1000)).toEqual({ x: 1 });
  });
});

describe('BACKEND-001: поиск профилей', () => {
  it('регистр кириллицы снимается при сохранении и в запросе', () => {
    const s = searchName('maria_x', 'Мария Аниме');
    expect(s.includes(normalizeQuery('МАРИЯ'))).toBe(true);
    expect(s.includes(normalizeQuery('  аниме '))).toBe(true);
  });
  it('запрос нормализуется и обрезается', () => {
    expect(normalizeQuery('  A   B ')).toBe('a b');
    expect(normalizeQuery('x'.repeat(100)).length).toBe(40);
    expect(normalizeQuery(null)).toBe('');
  });
});
