import { describe, expect, it } from 'vitest';
import { toggleVote } from './vote';

const zero = { liked: false, disliked: false, likes: 3, dislikes: 2 };
describe('toggleVote', () => {
  it('ставит и снимает отметку', () => {
    const l = toggleVote(zero, 'like');
    expect(l).toEqual({ liked: true, disliked: false, likes: 4, dislikes: 2 });
    expect(toggleVote(l, 'like')).toEqual(zero);
  });
  it('дизлайк снимает лайк и наоборот', () => {
    const d = toggleVote(toggleVote(zero, 'like'), 'dislike');
    expect(d).toEqual({ liked: false, disliked: true, likes: 3, dislikes: 3 });
    expect(toggleVote(d, 'like')).toEqual({ liked: true, disliked: false, likes: 4, dislikes: 2 });
  });
});
