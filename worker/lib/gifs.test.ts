import { describe, expect, it } from 'vitest';
import { parseGiphy } from './gifs';
import { cleanBody, excerpt, hasLink } from './community';
import { gifLabel, gifToken, splitBody } from '../../shared/gif';

const T = gifToken('xT9IgG50Fb7Mi0prBC', 267, 200);

describe('GIF', () => {
  it('ответ GIPHY: только понятный id и размеры, следующая страница по offset', () => {
    const r = parseGiphy({ pagination: { total_count: 100, count: 24, offset: 0 }, data: [
      { id: 'xT9IgG50Fb7Mi0prBC', title: 'кот', images: { fixed_height: { url: 'https://media2.giphy.com/media/x/200.gif?cid=1', width: '267', height: '200' } } },
      { id: '../evil', images: { fixed_height: { width: '1', height: '1' } } },
      { id: 'abcdefg', images: { fixed_height: { width: '0', height: '200' } } },
    ] });
    expect(r.items).toEqual([{ token: T, preview: 'https://media.giphy.com/media/xT9IgG50Fb7Mi0prBC/100.gif', w: 267, h: 200, title: 'кот' }]);
    expect(r.next).toBe('24');
    expect(parseGiphy({ pagination: { total_count: 24, count: 24, offset: 0 }, data: [] }).next).toBeNull();
  });
  it('разбор текста: GIF отдельно, чужие ссылки остаются текстом', () => {
    expect(splitBody('привет\n' + T)).toEqual([{ text: 'привет' }, { gif: { src: 'https://media.giphy.com/media/xT9IgG50Fb7Mi0prBC/200.gif', w: 267, h: 200 } }]);
    expect(splitBody('[gif:https://evil.example/x.gif:1x1]')).toEqual([{ text: '[gif:https://evil.example/x.gif:1x1]' }]);
    expect(gifLabel('ха ' + T)).toBe('ха GIF');
    expect(excerpt(T)).toBe('GIF');
  });
  it('сообщение только с GIF проходит, не считается ссылкой, но не больше двух', () => {
    expect(cleanBody(T, 500)).toBe(T);
    expect(hasLink(T)).toBe(false);
    expect(() => cleanBody([T, T, T].join('\n'), 2000)).toThrow(/GIF/);
  });
});
