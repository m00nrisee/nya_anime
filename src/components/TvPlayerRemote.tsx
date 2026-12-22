import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type KeyboardEvent as ReactKeyEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { tvPlayerKey, TV_SEEK_SECONDS } from '../lib/tvPlayerRemote';

type Remote = { expanded: boolean; toggleFullscreen: () => void; back: () => void };
const RemoteContext = createContext<Remote | null>(null);
export const useTvPlayerRemote = () => useContext(RemoteContext);

function focusPlay(root: HTMLElement | null) {
  // Do not focus the cross-origin iframe; its key events cannot reach the parent.
  (root?.querySelector<HTMLElement>('[data-tv-player-play]') ?? root)?.focus({ preventScroll: true });
}

/** Stable across episode/track changes: the fullscreen element is not the keyed iframe. */
export function TvPlayerStage({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const wanted = useRef(false), nativeActive = useRef(false);
  const navigate = useNavigate();

  function close() {
    wanted.current = false;
    setExpanded(false);
    if (root.current && document.fullscreenElement === root.current) void document.exitFullscreen?.().catch(() => {});
    focusPlay(root.current);
  }
  function toggleFullscreen() {
    if (wanted.current) { close(); return; }
    const el = root.current;
    if (!el) return;
    wanted.current = true;
    // CSS fullscreen is an intentional fallback for TV browsers without the API.
    setExpanded(true);
    focusPlay(el);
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
    if (!enabled) return;
    const el = root.current;
    setExpanded(false);
    focusPlay(el);
    const changed = () => {
      if (document.fullscreenElement === el) {
        nativeActive.current = true;
        if (!wanted.current) void document.exitFullscreen?.().catch(() => {});
        else focusPlay(el);
      } else if (nativeActive.current) {
        nativeActive.current = false;
        wanted.current = false;
        setExpanded(false);
        focusPlay(el);
      }
    };
    document.addEventListener('fullscreenchange', changed);
    return () => {
      wanted.current = false;
      nativeActive.current = false;
      document.removeEventListener('fullscreenchange', changed);
      if (el && document.fullscreenElement === el) void document.exitFullscreen?.().catch(() => {});
    };
  }, [enabled]);
  useEffect(() => {
    if (!enabled || !expanded) return;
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
  return <RemoteContext.Provider value={enabled ? { expanded, toggleFullscreen, back } : null}>
    <div ref={root} className={'watch-stage' + (enabled ? ' tv-player-stage' : '') + (enabled && expanded ? ' tv-player-expanded' : '')}
      tabIndex={enabled ? -1 : undefined} onKeyDown={enabled ? onKey : undefined}>
      {children}
    </div>
  </RemoteContext.Provider>;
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
