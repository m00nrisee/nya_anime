import { describe, expect, it } from 'vitest';
import { commentTiming } from './commentTiming';

const base = { discussionEpisode: null, single: false, timestamp: 529, draftEpisode: null, playerEpisode: 3 };
describe('comment timing', () => {
  it('associates a timestamp in All episodes with the selected player episode', () => {
    expect(commentTiming(base)).toEqual({ episode: 3, timecode: 529 });
  });
  it('keeps the captured episode when the player switches', () => {
    expect(commentTiming({ ...base, draftEpisode: 3, playerEpisode: 4 })).toEqual({ episode: 3, timecode: 529 });
  });
  it('prioritizes the explicit discussion episode', () => {
    expect(commentTiming({ ...base, discussionEpisode: 2 })).toEqual({ episode: 2, timecode: 529 });
  });
  it('keeps ordinary comments general and preserves explicit episode comments', () => {
    expect(commentTiming({ ...base, timestamp: null })).toEqual({ episode: null, timecode: null });
    expect(commentTiming({ ...base, timestamp: null, discussionEpisode: 2 })).toEqual({ episode: 2, timecode: null });
  });
  it('never guesses a series without a valid episode', () => {
    expect(commentTiming({ ...base, playerEpisode: null })).toEqual({ episode: null, timecode: null });
    expect(commentTiming({ ...base, playerEpisode: 5001 })).toEqual({ episode: null, timecode: null });
  });
  it('supports single-episode titles', () => {
    expect(commentTiming({ ...base, single: true, playerEpisode: null })).toEqual({ episode: 1, timecode: 529 });
  });
});
