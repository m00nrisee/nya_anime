import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointer } from 'react';
import type { SkipSegment } from '../../shared/skipTimes';
import type { PlayerPreferences } from '../../shared/playerPreferences';

export const clock = (n: number) => {
  const s = Math.max(0, Math.floor(n)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
const IDLE_MS = 4000, DOUBLE_MS = 240;
/** Мышь открывает панель только из нижней части видео: примерно там, где стоят сама панель и название. */
export const inBarZone = (y: number, height: number) => height - y <= Math.max(120, height * 0.3);
/** Кнопки пропуска и следующей серии стоят рядом со слоем, но считаются частью плеера. */
const PROMPTS = '.watch-skip-overlay, .watch-next-overlay';
const inPrompt = (t: EventTarget | null) => t instanceof Element && !!t.closest(PROMPTS);

const PATHS = {
  play: 'M8.2 5.3c0-.9 1-1.5 1.8-1l9.3 6.7c.7.5.7 1.5 0 2L10 19.7c-.8.5-1.8 0-1.8-1z',
  pause: 'M8 4.8h1.8c.6 0 1 .4 1 1v12.4c0 .6-.4 1-1 1H8c-.6 0-1-.4-1-1V5.8c0-.6.4-1 1-1z M14.2 4.8H16c.6 0 1 .4 1 1v12.4c0 .6-.4 1-1 1h-1.8c-.6 0-1-.4-1-1V5.8c0-.6.4-1 1-1z',
  next: 'M5.5 6.4c0-.8.9-1.3 1.6-.8l7.6 5.6c.6.4.6 1.2 0 1.6l-7.6 5.6c-.7.5-1.6 0-1.6-.8z', nextLine: 'M18 6v12',
  prev: 'M18.5 6.4c0-.8-.9-1.3-1.6-.8l-7.6 5.6c-.6.4-.6 1.2 0 1.6l7.6 5.6c.7.5 1.6 0 1.6-.8z', prevLine: 'M6 6v12',
  sound: 'M11 6 7.6 8.9H5a1 1 0 0 0-1 1v4.2a1 1 0 0 0 1 1h2.6L11 18z', loud: 'M14.6 9.4a3.8 3.8 0 0 1 0 5.2 M17.2 6.9a7.4 7.4 0 0 1 0 10.2', off: 'M15 9.8l4.6 4.6 M19.6 9.8L15 14.4',
  back: 'M4.5 5v4.6h4.6 M5 9.6a8 8 0 1 1-1 4', ahead: 'M19.5 5v4.6h-4.6 M19 9.6a8 8 0 1 0 1 4',
  gear: 'M4 8h8.5 M17.5 8H20 M4 16h2.5 M11.5 16H20 M15 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M9 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  full: 'M4.5 9V6A1.5 1.5 0 0 1 6 4.5h3 M15 4.5h3A1.5 1.5 0 0 1 19.5 6v3 M19.5 15v3a1.5 1.5 0 0 1-1.5 1.5h-3 M9 19.5H6A1.5 1.5 0 0 1 4.5 18v-3',
  small: 'M9 4.5v3A1.5 1.5 0 0 1 7.5 9h-3 M15 4.5v3A1.5 1.5 0 0 0 16.5 9h3 M19.5 15h-3a1.5 1.5 0 0 0-1.5 1.5v3 M4.5 15h3A1.5 1.5 0 0 1 9 16.5v3',
};
const Icon = ({ solid, line }: { solid?: string; line?: string }) => <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
  {solid ? <path d={solid} fill="currentColor" /> : null}
  {line ? <path d={line} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /> : null}
</svg>;

const Step = ({ ahead }: { ahead?: boolean }) => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
  <path d={ahead ? PATHS.ahead : PATHS.back} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  <text x="12" y="16.4" textAnchor="middle" fontSize="7.4" fontWeight="700" fill="currentColor">10</text>
</svg>;
/** Лучшее доступное качество серии: какое включено сейчас, источник не сообщает. */
export type PlayerQuality = 'HD' | 'SD' | null;
const QUALITY = {
  HD: 'M6.9 9.3v5.4 M10.7 9.3v5.4 M6.9 12h3.8 M13.7 9.3v5.4h1.1a2.7 2.7 0 0 0 0-5.4z',
  SD: 'M10.6 10.3c-.4-.65-1-1-1.8-1-1 0-1.8.5-1.8 1.35 0 1.9 3.8.8 3.8 2.7 0 .85-.9 1.35-1.9 1.35-.9 0-1.6-.35-2-1 M13.7 9.3v5.4h1.1a2.7 2.7 0 0 0 0-5.4z',
  none: 'M8 14.2v-1.4 M12 14.2v-2.9 M16 14.2V9.8',
};
const Quality = ({ best }: { best: PlayerQuality }) => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <rect x="2.6" y="5.6" width="18.8" height="12.8" rx="3" /><path d={QUALITY[best ?? 'none']} />
</svg>;
const Switch = ({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) =>
  <button type="button" role="switch" aria-checked={on} className="np-switch" onClick={() => onChange(!on)}><span>{label}</span><i aria-hidden="true" /></button>;

export type PlayerSignal = { id: number; text: string; side?: 'left' | 'right'; icon?: 'play' | 'pause' };
export type PlayerTitle = { anime: string; episode: number; name?: string };

/** Управление Nya поверх чужого iframe. Показывается только пока идёт сама серия: на рекламе слой снимается целиком. */
export function PlayerControls({ playing, duration, getPosition, segments, prefs, signal, expanded, pinned, prompts, title, quality, onToggle, onSeek, onStep, onVolume, onMute, onRate, onPrefs, onFullscreen, onPrevious, onNext, onQuality }: {
  playing: boolean; duration: number; getPosition: () => number; segments: readonly SkipSegment[]; prefs: PlayerPreferences; signal: PlayerSignal | null; expanded: boolean; pinned: boolean; prompts: string; title: PlayerTitle; quality: PlayerQuality;
  onToggle: () => void; onSeek: (point: number) => void; onStep: (direction: -1 | 1) => void; onVolume: (v: number) => void; onMute: () => void; onRate: (r: number) => void;
  onPrefs: (p: Partial<PlayerPreferences>) => void; onFullscreen: () => void; onPrevious?: () => void; onNext?: () => void; onQuality: () => void;
}) {
  const [awake, setAwake] = useState(true), [menu, setMenu] = useState(false), [, tick] = useState(0);
  const [drag, setDrag] = useState<number | null>(null), [hover, setHover] = useState<number | null>(null);
  const idle = useRef(0), tapTimer = useRef(0), lastTap = useRef(-10000), touch = useRef(false);
  const line = useRef<HTMLDivElement>(null), near = useRef(false), aimTimer = useRef(0);
  const [aim, setAim] = useState(false);
  const root = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null);
  // Курсор стоит на панели или на кнопке пропуска: пока он там, панель не прячется
  const [hold, setHoldState] = useState<'bar' | 'prompt' | null>(null), held = useRef(hold);
  const setHold = (v: typeof hold) => { held.current = v; setHoldState(v); };
  const shown = awake || pinned || !playing || menu || drag !== null || hold !== null;
  const shownNow = useRef(shown); shownNow.current = shown;

  const wake = (ms = IDLE_MS) => { setAwake(true); window.clearTimeout(idle.current); idle.current = window.setTimeout(() => setAwake(false), ms); };
  /** Мышь над видео: курсор виден всегда, а панель — только возле низа. */
  function hoverAt(x: number, y: number, height: number) {
    setAim(true); window.clearTimeout(aimTimer.current); aimTimer.current = window.setTimeout(() => setAim(false), IDLE_MS);
    const was = near.current;
    near.current = inBarZone(y, height) && (shownNow.current || !underPrompt(x));
    setHold(near.current && y >= bar.current!.offsetTop ? 'bar' : null);
    if (near.current) wake(); else if (was) wake(prompts ? 900 : 350);
  }
  /** Путь к кнопке: пока панель скрыта, мышь над кнопкой и под ней панель не открывает, иначе кнопка уезжала бы из-под курсора. */
  function underPrompt(x: number) {
    const left = root.current!.getBoundingClientRect().left;
    return [...root.current!.parentElement!.querySelectorAll(PROMPTS)].some((el) => { const r = el.getBoundingClientRect(); return x >= r.left - left - 80 && x <= r.right - left + 80; });
  }
  useEffect(() => {
    const stack = root.current!.parentElement!;
    const move = (e: PointerEvent) => { if (e.pointerType === 'mouse' && inPrompt(e.target) && shownNow.current && held.current !== 'prompt') setHold('prompt'); };
    const out = (e: PointerEvent) => { if (e.pointerType === 'mouse' && held.current === 'prompt' && inPrompt(e.target) && !inPrompt(e.relatedTarget)) { setHold(null); wake(900); } };
    stack.addEventListener('pointermove', move); stack.addEventListener('pointerout', out);
    return () => { stack.removeEventListener('pointermove', move); stack.removeEventListener('pointerout', out); };
  }, []);
  // Кнопка исчезла под курсором: события ухода не будет
  useEffect(() => { if (held.current === 'prompt') { setHold(null); wake(); } }, [prompts]);
  const started = useRef(false);
  useEffect(() => () => window.clearTimeout(aimTimer.current), []);
  useEffect(() => { wake(!started.current || near.current || touch.current ? IDLE_MS : 900); started.current = true; return () => { window.clearTimeout(idle.current); window.clearTimeout(tapTimer.current); }; }, [playing]);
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

  // Вход важен и без движения: после подгрузки слой появляется прямо под стоящим курсором
  const onMouse = (e: ReactPointer) => { if (e.pointerType !== 'mouse') return; const r = e.currentTarget.getBoundingClientRect(); hoverAt(e.clientX - r.left, e.clientY - r.top, r.height); };
  return <div ref={root} className={'np' + (shown ? ' on' : '') + (playing ? '' : ' paused') + (aim ? ' aim' : '')}
    onPointerMove={onMouse} onPointerEnter={onMouse}
    onPointerLeave={(e) => { if (e.pointerType !== 'mouse' || drag !== null) return; const toPrompt = inPrompt(e.relatedTarget) && shown; setHold(toPrompt ? 'prompt' : null); if (near.current) { near.current = false; if (!toPrompt) wake(350); } }}
    onFocus={(e) => { if (e.target.matches(':focus-visible')) wake(6000); }}>
    <div className="np-area" onPointerDown={(e) => { touch.current = e.pointerType !== 'mouse'; }}
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); tap(e.clientX - r.left, r.width); }} />
    <i className="np-shade" aria-hidden="true" />
    {signal ? <div key={signal.id} className={'np-signal' + (signal.side ? ' ' + signal.side : '') + (signal.icon ? ' round' : '')} role="status">{signal.icon ? <><Icon solid={PATHS[signal.icon]} /><span className="sr-only">{signal.text}</span></> : signal.text}</div> : null}
    <div ref={bar} className="np-bar">
      <div className={'np-head' + (tip === null ? '' : tip > duration * 0.8 ? ' tip-end' : tip < duration * 0.5 ? ' tip-start' : '')}>
        <div className="np-title"><strong>{title.episode} серия{title.name ? <> <i>·</i> {title.name}</> : null}</strong><span>{title.anime}</span></div>
        <span className="np-time">{clock(position)} <span>/ {clock(duration)}</span></span>
      </div>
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
        <div className="np-side np-volume">
          <button type="button" className="np-btn" aria-label={silent ? 'Включить звук' : 'Выключить звук'} title="Звук (M)" onClick={onMute}><Icon solid={PATHS.sound} line={silent ? PATHS.off : PATHS.loud} /></button>
          <input type="range" min={0} max={1} step={0.05} value={silent ? 0 : prefs.volume} aria-label="Громкость" style={{ '--v': (silent ? 0 : prefs.volume) * 100 + '%' } as CSSProperties} onChange={(e) => onVolume(Number(e.target.value))} />
        </div>
        <div className="np-main">
          <button type="button" className="np-btn" aria-label="Предыдущая серия" title="Предыдущая серия" disabled={!onPrevious} onClick={onPrevious}><Icon solid={PATHS.prev} line={PATHS.prevLine} /></button>
          <button type="button" className="np-btn np-wide" aria-label="Назад на 10 секунд" title="Назад на 10 секунд (←)" onClick={() => onStep(-1)}><Step /></button>
          <button type="button" className="np-btn np-play" aria-label={playing ? 'Пауза' : 'Смотреть'} title={(playing ? 'Пауза' : 'Смотреть') + ' (пробел)'} onClick={onToggle}><Icon solid={playing ? PATHS.pause : PATHS.play} /></button>
          <button type="button" className="np-btn np-wide" aria-label="Вперёд на 10 секунд" title="Вперёд на 10 секунд (→)" onClick={() => onStep(1)}><Step ahead /></button>
          <button type="button" className="np-btn" aria-label="Следующая серия" title="Следующая серия" disabled={!onNext} onClick={onNext}><Icon solid={PATHS.next} line={PATHS.nextLine} /></button>
        </div>
        <div className="np-side np-end">
          <button type="button" className="np-btn" aria-label={'Качество' + (quality ? ', доступно ' + quality : '')} title="Качество" onClick={onQuality}><Quality best={quality} /></button>
          <button type="button" className="np-btn" aria-label="Настройки плеера" title="Настройки" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><Icon line={PATHS.gear} /></button>
          <button type="button" className="np-btn" aria-label={expanded ? 'Выйти из полного экрана' : 'Во весь экран'} title={(expanded ? 'Выйти из полного экрана' : 'Во весь экран') + ' (F)'} onClick={onFullscreen}><Icon line={expanded ? PATHS.small : PATHS.full} /></button>
        </div>
      </div>
    </div>
    {menu ? <div className="np-menu" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(false); } }}>
      <strong>Скорость</strong>
      <div className="np-rates">{RATES.map((r) => <button key={r} type="button" aria-pressed={prefs.rate === r} onClick={() => onRate(r)}>{String(r).replace('.', ',')}</button>)}</div>
      <Switch on={prefs.autoSkipOpening} onChange={(v) => onPrefs({ autoSkipOpening: v })} label="Автопропуск опенинга" />
      <Switch on={prefs.autoSkipEnding} onChange={(v) => onPrefs({ autoSkipEnding: v })} label="Автопропуск эндинга" />
      <Switch on={prefs.autoAdvance} onChange={(v) => onPrefs({ autoAdvance: v })} label="Следующая серия сама" />
    </div> : null}
  </div>;
}
