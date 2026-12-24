import { describe, expect, it } from 'vitest';
import { playerKey } from '../playerKeys';

const key = (code: string, mod = {}) => playerKey({ code, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...mod });
describe('клавиши плеера', () => {
  it('работают по месту клавиши, то есть и в русской раскладке', () => {
    expect(['Space', 'KeyF', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyM'].map((c) => key(c)))
      .toEqual(['toggle', 'fullscreen', 'rewind', 'forward', 'louder', 'quieter', 'mute']);
  });
  it('не мешают сочетаниям браузера и другим буквам', () => {
    expect(key('KeyF', { ctrlKey: true })).toBeNull();
    expect(key('KeyF', { metaKey: true })).toBeNull();
    expect(key('KeyG')).toBeNull();
  });
});
