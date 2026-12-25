import { useEffect, useRef, useState } from 'react';
import type { SkipSegment } from '../../shared/skipTimes';

export const AUTO_SKIP_MS = 5000;

export const NextPrompt = ({ onNext }: { onNext: () => void }) => <div className="watch-next-overlay">
  <button type="button" className="watch-skip-button" onClick={onNext}><strong>Следующая серия</strong></button>
</div>;

/** Кнопка пропуска. При включённом автопропуске под ней убывает полоска; на паузе она стоит. */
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
  return <div className={'watch-skip-overlay' + (auto ? ' auto' : '')}>
    <button type="button" className="watch-skip-button" onClick={onSkip}><strong>{kind === 'op' ? 'Пропустить опенинг' : 'Пропустить эндинг'}</strong></button>
    {auto ? <button type="button" className="watch-skip-cancel" onClick={onCancel} aria-label="Не пропускать" title="Не пропускать">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.8 12C4.9 8.1 8.1 6 12 6s7.1 2.1 9.2 6c-2.1 3.9-5.3 6-9.2 6s-7.1-2.1-9.2-6z" /><circle cx="12" cy="12" r="2.8" /></svg>
    </button> : null}
    {auto ? <span className="watch-skip-bar" aria-hidden="true"><i style={{ transform: `scaleX(${left / AUTO_SKIP_MS})` }} /></span> : null}
  </div>;
}
