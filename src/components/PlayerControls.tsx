import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointer } from 'react';
import type { SkipSegment } from '../../shared/skipTimes';
import type { PlayerPreferences } from '../../shared/playerPreferences';
import { Checkbox } from './ds';

export const clock = (n: number) => {
  const s = Math.max(0, Math.floor(n)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
const IDLE_MS = 2600, DOUBLE_MS = 240;

const PATHS = {
  play: 'M7 4.5v15l12.5-7.5z', pause: 'M7 5h3.6v14H7z M13.4 5H17v14h-3.6z', next: 'M5 5v14l10-7z M16.5 5H19v14h-2.5z',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z', loud: 'M15 9a4.2 4.2 0 0 1 0 6 M17.6 6.4a7.9 7.9 0 0 1 0 11.2', off: 'M15.5 9.5l5 5 M20.5 9.5l-5 5',
  back: 'M11.5 4.5L7.5 8l4 3.5 M7.8 8h5.7a5.7 5.7 0 1 1-5.6 6.8', ahead: 'M12.5 4.5l4 3.5-4 3.5 M16.2 8h-5.7a5.7 5.7 0 1 0 5.6 6.8',
  gear: 'M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 4.6v4.8 M9 14.6v4.8',
  full: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5', small: 'M9 4v5H4 M15 4v5h5 M20 15h-5v5 M4 15h5v5',
};
const Icon = ({ solid, line }: { solid?: string; line?: string }) => <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
  {solid ? <path d={solid} fill="currentColor" /> : null}
  {line ? <path d={line} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /> : null}
</svg>;

export type PlayerSignal = { id: number; text: string; side?: 'left' | 'right' };

/** Управление Nya поверх чужого iframe. Показывается только пока идёт сама серия: на рекламе слой снимается целиком. */
export function PlayerControls({ playing, duration, getPosition, segments, prefs, signal, expanded, pinned, onToggle, onSeek, onStep, onVolume, onMute, onRate, onPrefs, onFullscreen, onNext, onQuality }: {
  playing: boolean; duration: number; getPosition: () => number; segments: readonly SkipSegment[]; prefs: PlayerPreferences; signal: PlayerSignal | null; expanded: boolean; pinned: boolean;
  onToggle: () => void; onSeek: (point: number) => void; onStep: (direction: -1 | 1) => void; onVolume: (v: number) => void; onMute: () => void; onRate: (r: number) => void;
  onPrefs: (p: Partial<PlayerPreferences>) => void; onFullscreen: () => void; onNext?: () => void; onQuality: () => void;
}) {
  const [awake, setAwake] = useState(true), [menu, setMenu] = useState(false), [, tick] = useState(0);
  const [drag, setDrag] = useState<number | null>(null), [hover, setHover] = useState<number | null>(null);
  const idle = useRef(0), tapTimer = useRef(0), lastTap = useRef(-10000), touch = useRef(false);
  const line = useRef<HTMLDivElement>(null);
  const shown = awake || pinned || !playing || menu || drag !== null;

  const wake = (ms = IDLE_MS) => { setAwake(true); window.clearTimeout(idle.current); idle.current = window.setTimeout(() => setAwake(false), ms); };
  useEffect(() => { wake(); return () => { window.clearTimeout(idle.current); window.clearTimeout(tapTimer.current); }; }, [playing]);
  useEffect(() => { if (signal) wake(1500); }, [signal?.id]);
  // Источник сообщает время раз в секунду; между сообщениями шкала идёт сама
  useEffect(() => { if (!shown) return; const t = window.setInterval(() => tick((n) => n + 1), 200); return () => window.clearInterval(t); }, [shown]);

  function tap(x: number, width: number) {
    const now = performance.now(), double = now - lastTap.current < DOUBLE_MS + 60;
    window.clearTimeout(tapTimer.current);
    if (menu) { setMenu(false); return; }
    if (touch.current) {
      const side = x < width * 0.38 ? -1 : x > width * 0.62 ? 1 : 0;
      lastTap.current = now;
      if (double && side) { onStep(side); return; }
      tapTimer.current = window.setTimeout(() => { if (awake) { window.clearTimeout(idle.current); setAwake(false); } else wake(); }, side ? DOUBLE_MS : 0);
    } else if (double) { lastTap.current = -10000; onFullscreen(); }
    else { lastTap.current = now; tapTimer.current = window.setTimeout(onToggle, DOUBLE_MS); }
  }
  const at = (e: ReactPointer) => {
    const r = line.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * duration;
  };
  const position = Math.min(duration, drag ?? getPosition()), tip = drag ?? hover;
  const tipSegment = tip === null ? null : segments.find((s) => tip >= s.start && tip < s.end);
  const percent = (n: number) => 100 * n / duration + '%';
  const silent = prefs.muted || prefs.volume === 0;

  return <div className={'np' + (shown ? ' on' : '')}
    onPointerMove={(e) => { if (e.pointerType === 'mouse') wake(); }}
    onPointerLeave={(e) => { if (e.pointerType === 'mouse' && drag === null) wake(350); }}
    onFocus={(e) => { if (e.target.matches(':focus-visible')) wake(6000); }}>
    <div className="np-area" onPointerDown={(e) => { touch.current = e.pointerType !== 'mouse'; }}
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); tap(e.clientX - r.left, r.width); }} />
    {signal ? <div key={signal.id} className={'np-signal' + (signal.side ? ' ' + signal.side : '')} role="status">{signal.text}</div> : null}
    <button type="button" className="np-quality" onClick={onQuality}>Качество</button>
    <div className="np-bar">
      <div ref={line} className={'np-line' + (drag !== null ? ' drag' : '')} role="slider" tabIndex={0} aria-label="Перемотка" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(position)} aria-valuetext={clock(position)}
        onPointerDown={(e) => { if (e.button !== 0) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDrag(at(e)); }}
        onPointerMove={(e) => { const p = at(e); if (drag !== null) setDrag(p); else if (e.pointerType === 'mouse') setHover(p); }}
        onPointerUp={(e) => { if (drag !== null) { onSeek(at(e)); setDrag(null); setHover(null); } }}
        onPointerCancel={() => setDrag(null)} onPointerLeave={() => setHover(null)}>
        <span className="np-track">
          <i className="np-fill" style={{ width: percent(position) }} />
          {segments.map((s) => <i key={s.kind} className="np-seg" style={{ left: percent(s.start), width: percent(s.end - s.start) }} />)}
        </span>
        <b className="np-knob" style={{ left: percent(position) }} />
        {tip !== null ? <span className="np-tip" style={{ '--x': percent(tip) } as CSSProperties}>{clock(tip)}{tipSegment ? (tipSegment.kind === 'op' ? ' · Опенинг' : ' · Эндинг') : ''}</span> : null}
      </div>
      <div className="np-row">
        <button type="button" className="np-btn" aria-label={playing ? 'Пауза' : 'Смотреть'} title={(playing ? 'Пауза' : 'Смотреть') + ' (пробел)'} onClick={onToggle}><Icon solid={playing ? PATHS.pause : PATHS.play} /></button>
        <button type="button" className="np-btn np-wide" aria-label="Назад на 10 секунд" title="Назад на 10 секунд (←)" onClick={() => onStep(-1)}><Icon line={PATHS.back} /></button>
        <button type="button" className="np-btn np-wide" aria-label="Вперёд на 10 секунд" title="Вперёд на 10 секунд (→)" onClick={() => onStep(1)}><Icon line={PATHS.ahead} /></button>
        {onNext ? <button type="button" className="np-btn" aria-label="Следующая серия" title="Следующая серия" onClick={onNext}><Icon solid={PATHS.next} /></button> : null}
        <div className="np-volume">
          <button type="button" className="np-btn" aria-label={silent ? 'Включить звук' : 'Выключить звук'} title="Звук (M)" onClick={onMute}><Icon solid={PATHS.sound} line={silent ? PATHS.off : PATHS.loud} /></button>
          <input type="range" min={0} max={1} step={0.05} value={silent ? 0 : prefs.volume} aria-label="Громкость" style={{ '--v': (silent ? 0 : prefs.volume) * 100 + '%' } as CSSProperties} onChange={(e) => onVolume(Number(e.target.value))} />
        </div>
        <span className="np-time">{clock(position)} <span>/ {clock(duration)}</span></span>
        <span className="np-gap" />
        <button type="button" className="np-btn" aria-label="Настройки плеера" title="Настройки" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><Icon line={PATHS.gear} /></button>
        <button type="button" className="np-btn" aria-label={expanded ? 'Выйти из полного экрана' : 'Во весь экран'} title={(expanded ? 'Выйти из полного экрана' : 'Во весь экран') + ' (F)'} onClick={onFullscreen}><Icon line={expanded ? PATHS.small : PATHS.full} /></button>
      </div>
    </div>
    {menu ? <div className="np-menu" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(false); } }}>
      <strong>Скорость</strong>
      <div className="np-rates">{RATES.map((r) => <button key={r} type="button" aria-pressed={prefs.rate === r} onClick={() => onRate(r)}>{String(r).replace('.', ',')}</button>)}</div>
      <Checkbox checked={prefs.autoSkipOpening} onChange={(v) => onPrefs({ autoSkipOpening: v })} label="Автопропуск опенинга" />
      <Checkbox checked={prefs.autoSkipEnding} onChange={(v) => onPrefs({ autoSkipEnding: v })} label="Автопропуск эндинга" />
      <Checkbox checked={prefs.autoAdvance} onChange={(v) => onPrefs({ autoAdvance: v })} label="Следующая серия сама" />
    </div> : null}
  </div>;
}
