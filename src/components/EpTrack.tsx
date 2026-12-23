/** Больше этого числа клеток в строке не читаются — показываем сплошную полосу. */
const MAX_CELLS = 30;

/**
 * Дорожка серий: видно, что просмотрено, что уже вышло и чего ещё ждать.
 * Числа всегда написаны рядом текстом, поэтому сама дорожка для чтения вслух скрыта.
 */
export function EpTrack({ episode, aired, total, small, done }: { episode: number; aired: number; total: number; small?: boolean; done?: boolean }) {
  const len = Math.max(total, aired, episode);
  if (!len) return null;
  const cls = 'ep-track' + (small ? ' sm' : '') + (done ? ' done' : '');
  if (len > MAX_CELLS) {
    const pct = (n: number) => `${Math.min(100, (n / len) * 100)}%`;
    return (
      <div className={cls + ' long'} aria-hidden="true">
        <i className="aired" style={{ width: pct(aired) }} />
        <i className="seen" style={{ width: pct(episode) }} />
      </div>
    );
  }
  return (
    <div className={cls} aria-hidden="true">
      {Array.from({ length: len }, (_, i) => <i key={i} className={i < episode ? 'seen' : i < aired ? 'aired' : undefined} />)}
    </div>
  );
}
