import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type KeyboardEvent as ReactKeyEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { keysBusy, playerKey, trackFocusSource } from '../lib/playerKeys';
import { tvPlayerKey, TV_SEEK_SECONDS } from '../lib/tvPlayerRemote';

type Remote = { expanded: boolean; toggleFullscreen: () => void; back: () => void };
const RemoteContext = createContext<Remote | null>(null);
const StageFullscreenContext = createContext<{ toggle: () => void; expanded: boolean } | null>(null);
export const useStageFullscreen = () => useContext(StageFullscreenContext);
export const useTvPlayerRemote = () => useContext(RemoteContext);

function focusPlay(root: HTMLElement | null) {
  // Do not focus the cross-origin iframe; its key events cannot reach the parent.
  (root?.querySelector<HTMLElement>('[data-tv-player-play]') ?? root)?.focus({ preventScroll: true });
}

/** Stable across episode/track changes: the fullscreen element is not the keyed iframe. */
export function TvPlayerStage({ enabled, ready, returnFocus, children }: { enabled: boolean; ready: boolean; returnFocus: boolean; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const wanted = useRef(false), nativeActive = useRef(false);
  const readyRef = useRef(ready); readyRef.current = ready;
  const returnRef = useRef(returnFocus); returnRef.current = returnFocus;
  const navigate = useNavigate();

  function close() {
    wanted.current = false;
    setExpanded(false);
    if (root.current && document.fullscreenElement === root.current) void document.exitFullscreen?.().catch(() => {});
    if (enabled) focusPlay(root.current);
  }
  function toggleFullscreen() {
    if (wanted.current) { close(); return; }
    const el = root.current;
    if (!el) return;
    wanted.current = true;
    // CSS fullscreen is an intentional fallback for browsers without the API.
    setExpanded(true);
    if (enabled) focusPlay(el);
    if (el.requestFullscreen) {
      try {
        void el.requestFullscreen().then(() => {
          if (!wanted.current && document.fullscreenElement === el) void document.exitFullscreen?.().catch(() => {});
        }).catch(() => {});
      } catch { /* CSS fallback remains active. */ }
    }
  }
  function back() {
    if (wanted.current || (root.current && document.fullscreenElement === root.current)) close();
    else navigate('/tv');
  }
  useEffect(() => {
    const el = root.current;
    setExpanded(false);
    if (enabled) focusPlay(el);
    const changed = () => {
      if (document.fullscreenElement === el) {
        nativeActive.current = true;
        if (!wanted.current) void document.exitFullscreen?.().catch(() => {});
        else if (enabled) focusPlay(el);
      } else if (nativeActive.current) {
        nativeActive.current = false;
        wanted.current = false;
        setExpanded(false);
        if (enabled) focusPlay(el);
      }
    };
    const escape = (event: KeyboardEvent) => {
      // F открывает видео с любого места страницы
      if (!enabled && !event.defaultPrevented && !event.repeat && playerKey(event) === 'fullscreen' &&
          (readyRef.current || wanted.current) && !keysBusy(event.target)) {
        event.preventDefault(); toggleFullscreen(); return;
      }
      if (!enabled && wanted.current && event.key === 'Escape' && !document.fullscreenElement) {
        event.preventDefault(); close();
      }
    };
    document.addEventListener('fullscreenchange', changed);
    document.addEventListener('keydown', escape);
    // После щелчка по видео фокус уходит в чужой iframe, и клавиши сайту не видны — забираем его обратно.
    // В комнате и на ТВ не трогаем.
    let back = 0;
    const blur = () => {
      window.clearTimeout(back);
      back = window.setTimeout(() => {
        const at = document.activeElement;
        if (!enabled && returnRef.current && at instanceof HTMLIFrameElement && el?.contains(at)) el.focus({ preventScroll: true });
      }, 0);
    };
    window.addEventListener('blur', blur);
    const untrack = trackFocusSource();
    return () => {
      wanted.current = false;
      nativeActive.current = false;
      document.removeEventListener('fullscreenchange', changed);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('blur', blur); window.clearTimeout(back); untrack();
      if (el && document.fullscreenElement === el) void document.exitFullscreen?.().catch(() => {});
    };
  }, [enabled]);
  useEffect(() => {
    if (!expanded) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = old; };
  }, [enabled, expanded]);

  // On a keyed iframe replacement the old focused button is removed.
  useEffect(() => {
    if (enabled && document.activeElement === document.body) focusPlay(root.current);
  });

  function onKey(e: ReactKeyEvent) {
    if (!enabled || e.defaultPrevented || tvPlayerKey(e) !== 'back') return;
    const target = e.target as HTMLElement;
    if (target.matches('input, textarea, select') || target.isContentEditable) return;
    e.preventDefault(); e.stopPropagation();
    if (!e.repeat) back();
  }
  return <StageFullscreenContext.Provider value={enabled ? null : { toggle: toggleFullscreen, expanded }}><RemoteContext.Provider value={enabled ? { expanded, toggleFullscreen, back } : null}>
    <div ref={root} className={'watch-stage' + (enabled ? ' tv-player-stage' : '') + (expanded ? ' watch-player-expanded' : '') + (enabled && expanded ? ' tv-player-expanded' : '')}
      tabIndex={-1} onKeyDown={enabled ? onKey : undefined}>
      {children}
      {!enabled && (ready || expanded) ? <button type="button" className="watch-fullscreen-toggle" aria-label={expanded ? 'Выйти из полноэкранного режима' : 'Во весь экран (Nya Anime)'} title={expanded ? 'Выйти из полноэкранного режима' : 'Во весь экран (Nya Anime)'} onClick={toggleFullscreen}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={expanded ? 'M9 3v6H3 M15 3v6h6 M21 15h-6v6 M3 15h6v6' : 'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6'}/></svg>
      </button> : null}
    </div>
  </RemoteContext.Provider></StageFullscreenContext.Provider>;
}

export function TvPlayerControls({ playing, canSeek, onToggle, onSeek, onNext, onRetry, onRestart }: {
  playing: boolean; canSeek: boolean; onToggle: () => void; onSeek: (direction: -1 | 1) => void; onNext?: () => void; onRetry?: () => void; onRestart?: () => void;
}) {
  const remote = useTvPlayerRemote();
  const controls = useRef<HTMLDivElement>(null);
  useEffect(() => { if (remote) focusPlay(controls.current); }, [!!remote]);
  useEffect(() => {
    if (remote && document.activeElement === document.body) focusPlay(controls.current);
  }, [!!onNext, !!onRetry, !!onRestart, !!remote]);
  if (!remote) return null;

  function key(e: ReactKeyEvent) {
    if (e.defaultPrevented) return;
    const action = tvPlayerKey(e);
    if (!action || action === 'back') return; // Stage handles Back, including while loading.
    e.preventDefault(); e.stopPropagation();
    if (action === 'rewind' || action === 'forward') {
      if (!e.repeat && canSeek) onSeek(action === 'rewind' ? -1 : 1);
      return;
    }
    const buttons = Array.from(controls.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (action === 'ok') {
      if (!e.repeat) (buttons[index] ?? buttons[0])?.click();
    } else {
      const next = index < 0 ? 0 : (index + (action === 'previous' ? -1 : 1) + buttons.length) % buttons.length;
      buttons[next]?.focus({ preventScroll: true });
    }
  }
  return <div ref={controls} className="tv-player-controls" role="group" aria-label="Управление пультом" onKeyDown={key}>
    <div className="tv-player-buttons">
      <button type="button" data-tv-player-play onClick={onToggle}>{playing ? 'Пауза' : 'Воспроизвести'}</button>
      <button type="button" onClick={remote.toggleFullscreen}>{remote.expanded ? 'Свернуть экран' : 'Во весь экран'}</button>
      {onRetry ? <button type="button" onClick={onRetry}>Повторить восстановление</button> : null}
      {onRestart ? <button type="button" onClick={onRestart}>Начать сначала</button> : null}
      {onNext ? <button type="button" onClick={onNext}>Следующая серия</button> : null}
      <button type="button" onClick={remote.back}>{remote.expanded ? 'Назад' : 'Вернуться на ТВ'}</button>
    </div>
    <small>{canSeek ? '← →  ' + TV_SEEK_SECONDS + ' сек · ' : 'Перемотка после загрузки · '}↑ ↓ Выбор кнопки · OK Нажать · Назад Выйти</small>
  </div>;
}
