// Лайк и дизлайк: взаимоисключающие отметки. Сразу показываем результат, сервер подтверждает.
export type Votes = { liked: boolean; disliked: boolean; likes: number; dislikes: number };
export type Mark = 'like' | 'dislike';

export function toggleVote(v: Votes, mark: Mark): Votes {
  if (mark === 'like') {
    if (v.liked) return { ...v, liked: false, likes: Math.max(0, v.likes - 1) };
    return { liked: true, likes: v.likes + 1, disliked: false, dislikes: v.disliked ? Math.max(0, v.dislikes - 1) : v.dislikes };
  }
  if (v.disliked) return { ...v, disliked: false, dislikes: Math.max(0, v.dislikes - 1) };
  return { disliked: true, dislikes: v.dislikes + 1, liked: false, likes: v.liked ? Math.max(0, v.likes - 1) : v.likes };
}
export const votesOf = (x: Votes): Votes => ({ liked: x.liked, disliked: !!x.disliked, likes: x.likes, dislikes: x.dislikes ?? 0 });
