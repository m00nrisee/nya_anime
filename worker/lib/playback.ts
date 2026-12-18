import type { PlaybackStatus } from '../../shared/playback';

/** Без официально подключённого провайдера нельзя включить воспроизведение.
 * Не делает запросов, не читает секреты и не возвращает URL.
 */
export function playbackStatus(): PlaybackStatus {
  return { state: 'disabled', reason: 'provider_not_configured' };
}
