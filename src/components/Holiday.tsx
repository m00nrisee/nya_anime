import { useMemo } from 'react';
import { usePrefs } from '../lib/prefs';

/** Зимний сезон: с 1 декабря по 14 января. */
export const snowSeason = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 14);

/** Праздничный снег поверх страницы (выключается в «Оформлении» и при сниженной анимации). */
export function HolidayDecor() {
  const p = usePrefs();
  const flakes = useMemo(() => Array.from({ length: 36 }, (_, i) => ({
    x: `${(i * 37) % 100}%`, s: `${3 + ((i * 7) % 5)}px`, o: 0.35 + ((i * 13) % 50) / 100,
    d: `${9 + ((i * 11) % 12)}s`, delay: `-${(i * 5) % 20}s`, drift: `${((i * 17) % 60) - 30}px`,
  })), []);
  if (!p.holiday || p.reduceMotion || !snowSeason()) return null;
  return (
    <div className="snow" aria-hidden="true">
      {flakes.map((f, i) => <i key={i} style={{ '--x': f.x, '--s': f.s, '--o': f.o, '--d': f.d, '--delay': f.delay, '--drift': f.drift } as React.CSSProperties} />)}
    </div>
  );
}
