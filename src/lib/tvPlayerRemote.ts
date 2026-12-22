// Parent-document remote input. No assumptions about the provider's iframe keyboard.
export type TvPlayerKey = 'back' | 'ok' | 'previous' | 'next' | 'rewind' | 'forward';
export function tvPlayerKey(e: Pick<KeyboardEvent, 'key' | 'keyCode' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>): TvPlayerKey | null {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  if (['Escape', 'GoBack', 'BrowserBack', 'Backspace'].includes(e.key) || e.keyCode === 461 || e.keyCode === 10009) return 'back';
  if (['Enter', 'OK', 'Select'].includes(e.key) || e.keyCode === 13 || e.keyCode === 23) return 'ok';
  switch (e.key) {
    case 'ArrowUp': return 'previous';
    case 'ArrowDown': return 'next';
    case 'ArrowLeft': return 'rewind';
    case 'ArrowRight': return 'forward';
    default: return null;
  }
}

export const TV_SEEK_SECONDS = 10;
export function tvSeekTarget(position: number, duration: number, direction: -1 | 1): number | null {
  if (!Number.isFinite(position) || !Number.isFinite(duration) || duration <= 0 || position < 0 || position > duration) return null;
  // An intentional seek must never manufacture an end-of-episode notification.
  return Math.max(0, Math.min(Math.max(0, duration - .1), position + direction * TV_SEEK_SECONDS));
}
export function tvModeFromSearch(search: string): boolean {
  return new URLSearchParams(search).get('tv') === '1';
}
