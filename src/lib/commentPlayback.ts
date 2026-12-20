import { useSyncExternalStore } from 'react';

// A title-scoped snapshot also survives mounting the editor after the player was paused.
type CommentPlayback = { animeId: number; episode: number; t: number | null };
let current: CommentPlayback | null = null;
let owner: symbol | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => current;
const notify = () => { for (const listener of listeners) listener(); };

export function selectCommentPlayback(animeId: number, episode: number | null) {
  const token = Symbol();
  owner = token;
  current = episode !== null && Number.isSafeInteger(episode) && episode >= 1 && episode <= 5000 ? { animeId, episode, t: null } : null;
  notify();
  return () => {
    if (owner === token) { owner = null; current = null; notify(); }
  };
}

export function recordCommentPlayback(animeId: number, episode: number, t: number) {
  if (!current || current.animeId !== animeId || current.episode !== episode || !Number.isFinite(t) || t < 0) return;
  const seconds = Math.floor(t);
  if (seconds === current.t) return;
  current = { ...current, t: seconds };
  notify();
}

export function useCommentPlayback(animeId: number) {
  const value = useSyncExternalStore(subscribe, snapshot, () => null);
  return value?.animeId === animeId ? value : null;
}
