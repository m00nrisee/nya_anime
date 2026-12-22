import { describe, expect, it } from 'vitest';
import { tvModeFromSearch, tvPlayerKey, tvSeekTarget } from '../tvPlayerRemote';
import { watchLink } from '../watchLink';

const key = (key: string, keyCode = 0, modifiers = {}) => tvPlayerKey({ key, keyCode, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...modifiers });
describe('TV player remote', () => {
  it.each(['Escape', 'GoBack', 'BrowserBack', 'Backspace'])('recognizes Back: %s', value => expect(key(value)).toBe('back'));
  it.each([461, 10009])('recognizes vendor Back code %d', code => expect(key('Unidentified', code)).toBe('back'));
  it.each(['Enter', 'OK', 'Select'])('recognizes OK: %s', value => expect(key(value)).toBe('ok'));
  it.each([13, 23])('recognizes remote OK code %d', code => expect(key('Unidentified', code)).toBe('ok'));
  it('separates focus and seeking arrows', () => {
    expect(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].map(value => key(value))).toEqual(['previous', 'next', 'rewind', 'forward']);
  });
  it('does not steal browser shortcuts and other keys', () => {
    expect(key('ArrowLeft', 37, { altKey: true })).toBeNull();
    expect(key('Enter', 13, { ctrlKey: true })).toBeNull();
    expect(key('a')).toBeNull();
  });
  it('clamps seeks to a confirmed finite video, without jumping to the very end', () => {
    expect(tvSeekTarget(50, 100, 1)).toBe(60);
    expect(tvSeekTarget(50, 100, -1)).toBe(40);
    expect(tvSeekTarget(5, 100, -1)).toBe(0);
    expect(tvSeekTarget(98, 100, 1)).toBe(99.9);
    expect(tvSeekTarget(NaN, 100, 1)).toBeNull();
    expect(tvSeekTarget(50, Infinity, 1)).toBeNull();
    expect(tvSeekTarget(101, 100, -1)).toBeNull();
  });
  it('only enables remote mode for explicit TV links', () => {
    expect(watchLink('anime')).toBe('/anime/anime#t-watch');
    expect(watchLink('anime', true)).toBe('/anime/anime?tv=1#t-watch');
    expect(tvModeFromSearch('?tv=1&ep=2')).toBe(true);
    expect(tvModeFromSearch('?tv=0')).toBe(false);
    expect(tvModeFromSearch('')).toBe(false);
  });
});
