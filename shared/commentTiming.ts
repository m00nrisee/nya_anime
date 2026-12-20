/** Resolve the series of a new root comment without guessing an old episode. */
export function commentTiming(input: { discussionEpisode?: number | null; single: boolean; timestamp: number | null; draftEpisode: number | null; playerEpisode: number | null }): { episode: number | null; timecode: number | null } {
  const valid = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 1 && n <= 5000;
  const timestamp = input.timestamp !== null && Number.isInteger(input.timestamp) && input.timestamp >= 0 && input.timestamp <= 21600 ? input.timestamp : null;
  const episode = valid(input.discussionEpisode) ? input.discussionEpisode : timestamp === null ? null : input.single ? 1 : valid(input.draftEpisode) ? input.draftEpisode : valid(input.playerEpisode) ? input.playerEpisode : null;
  return { episode, timecode: episode !== null ? timestamp : null };
}
