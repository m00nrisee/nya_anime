import { useEffect, useRef, useState } from 'react';
import type { SkipSegment } from '../../shared/skipTimes';

export const AUTO_SKIP_MS = 5000;

/** Кнопка пропуска. При включённом автопропуске под ней идёт отсчёт; на паузе он стоит. */
export function SkipPrompt({ kind, auto, playing, onSkip, onCancel }: {
  kind: SkipSegment['kind']; auto: boolean; playing: boolean; onSkip: () => void; onCancel: () => void;
}) {
  const [left, setLeft] = useState(AUTO_SKIP_MS);
  const rest = useRef(AUTO_SKIP_MS);
  const skip = useRef(onSkip); skip.current = onSkip;
  useEffect(() => {
    if (!auto || !playing) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      rest.current = Math.max(0, rest.current - (now - last)); last = now;
      setLeft(rest.current);
      // Плеер мог подвиснуть и не принять перемотку — повторяем, пока сегмент активен
      if (rest.current === 0) skip.current();
    }, 100);
    return () => window.clearInterval(timer);
  }, [auto, playing]);
  return <div className="watch-skip-overlay">
    <button type="button" className="watch-skip-button" onClick={onSkip}>{kind === 'op' ? 'Пропустить опенинг' : 'Пропустить эндинг'} <span aria-hidden="true">»</span></button>
    {auto ? <div className="watch-skip-auto">
      <span className="watch-skip-bar" aria-hidden="true"><i style={{ transform: `scaleX(${left / AUTO_SKIP_MS})` }} /></span>
      <span>До пропуска {Math.ceil(left / 1000)} сек</span>
      <button type="button" className="watch-skip-cancel" onClick={onCancel}>Не пропускать</button>
    </div> : null}
  </div>;
}
