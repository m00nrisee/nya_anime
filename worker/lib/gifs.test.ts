import { describe, expect, it } from 'vitest';
import { parseTenor } from './gifs';
import { cleanBody, excerpt, hasLink } from './community';
import { gifLabel, gifToken, splitBody } from '../../shared/gif';

const T = gifToken('AbCdEfGhAAAAM/cat-dance.gif', 220, 160);

describe('GIF', () => {
  it('ответ Tenor: берём только media.tenor.com и размеры', () => {
    const r = parseTenor({ next: 'CAgQ', results: [
      { id: '1', content_description: 'кот', media_formats: { tinygif: { url: 'https://media.tenor.com/AbCdEfGhAAAAM/cat-dance.gif', dims: [220, 160] } } },
      { id: '2', media_formats: { tinygif: { url: 'https://evil.example/x.gif', dims: [1, 1] } } },
      { id: '3', media_formats: { tinygif: { url: 'https://media.tenor.com/../../x.gif', dims: [1, 1] } } },
    ] });
    expect(r.items).toEqual([{ token: T, preview: 'https://media.tenor.com/AbCdEfGhAAAAM/cat-dance.gif', w: 220, h: 160, title: 'кот' }]);
    expect(r.next).toBe('CAgQ');
  });
  it('разбор текста: GIF отдельно, чужие ссылки остаются текстом', () => {
    expect(splitBody('привет\n' + T)).toEqual([{ text: 'привет' }, { gif: { src: 'https://media.tenor.com/AbCdEfGhAAAAM/cat-dance.gif', w: 220, h: 160 } }]);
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
