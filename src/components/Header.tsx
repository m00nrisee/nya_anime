import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import type { AnimeCard } from '../../shared/types';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { I } from './ui';

/** Четыре раздела; внутри — вкладки. tab.also — адреса, при которых вкладка тоже активна. */
type Tab = { to: string; label: string; priv?: boolean; exact?: boolean; also?: string[] };
type Section = { key: string; label: string; tabs: Tab[]; also?: string[] };
export const SECTIONS: Section[] = [
  { key: 'find', label: 'Каталог', tabs: [
    { to: '/catalog', label: 'Все', exact: true }, { to: '/catalog/ongoing', label: 'Онгоинги' }, { to: '/catalog/announces', label: 'Анонсы' },
    { to: '/top100', label: 'Топ-100' }, { to: '/genres', label: 'Жанры' }, { to: '/franchises', label: 'Франшизы', also: ['/guides'] },
  ] },
  { key: 'week', label: 'Расписание', tabs: [{ to: '/calendar', label: 'Расписание' }, { to: '/reports', label: 'Сводка недели', priv: true }] },
  { key: 'mine', label: 'Мой список', tabs: [
    { to: '/tracker', label: 'Трекер', priv: true }, { to: '/collections', label: 'Подборки', priv: true, also: ['/tops'] },
    { to: '/history', label: 'История', priv: true, also: ['/wrapped'] },
  ], also: ['/import'] },
  { key: 'people', label: 'Сообщество', tabs: [
    { to: '/community', label: 'Обсуждения' }, { to: '/people', label: 'Люди', also: ['/u/'] }, { to: '/messages', label: 'Сообщения', priv: true },
  ], also: ['/notifications'] },
];
const tabActive = (t: Tab, path: string) =>
  path === t.to || (!t.exact && path.startsWith(t.to + '/')) || !!t.also?.some((p) => path === p || path.startsWith(p.endsWith('/') ? p : p + '/'));
const inSection = (s: Section, path: string) => s.tabs.some((t) => tabActive(t, path)) || !!s.also?.some((p) => path.startsWith(p));

export function Header() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const sections = SECTIONS.map((s) => ({ ...s, tabs: s.tabs.filter((t) => !t.priv || user) })).filter((s) => s.tabs.length);
  const current = sections.find((s) => inSection(s, pathname));
  const counts = useCounts(!!user, pathname);
  return (
    <>
      <header className="wrap header">
        <Link to="/" className="logo" aria-label="Nya Anime, на главную">
          Nya<span>.</span>
        </Link>
        <nav className="nav" aria-label="Разделы">
          <NavLink to="/" end>Главная</NavLink>
          {sections.map((s) => (
            <Link key={s.key} to={s.tabs[0].to} className={current?.key === s.key ? 'active' : undefined} aria-current={current?.key === s.key ? 'true' : undefined}>
              {s.label}
            </Link>
          ))}
        </nav>
        <Search />
        {user ? (
          <div className="row" style={{ gap: 6 }}>
            <Link to="/notifications" className="icon-btn hdr-ico" aria-label={'Уведомления' + (counts.notifications ? ', новых: ' + counts.notifications : '')}>
              <I.bell size={18} />{counts.notifications ? <b className="dot-count">{counts.notifications > 99 ? '99+' : counts.notifications}</b> : null}
            </Link>
            <Link to="/messages" className="icon-btn hdr-ico" aria-label={'Сообщения' + (counts.messages ? ', непрочитанных: ' + counts.messages : '')}>
              <I.chat size={18} />{counts.messages ? <b className="dot-count">{counts.messages > 99 ? '99+' : counts.messages}</b> : null}
            </Link>
            <UserMenu handle={counts.handle} />
          </div>
        ) : (
          <div className="row" style={{ gap: 8 }}>
            <Link to="/login" className="btn ghost sm">Войти</Link>
            <Link to="/register" className="btn primary sm">Регистрация</Link>
          </div>
        )}
      </header>
      {current && current.tabs.length > 1 ? (
        <nav className="wrap subnav" aria-label={current.label}>
          {current.tabs.map((t) => (
            <Link key={t.to} to={t.to} className={tabActive(t, pathname) ? 'active' : undefined} aria-current={tabActive(t, pathname) ? 'page' : undefined}>{t.label}</Link>
          ))}
        </nav>
      ) : null}
    </>
  );
}

type Counts = { messages: number; notifications: number; handle: string | null };
/** Счётчики непрочитанного: при смене страницы и раз в минуту, пока вкладка открыта. */
function useCounts(on: boolean, path: string): Counts {
  const [c, setC] = useState<Counts>({ messages: 0, notifications: 0, handle: null });
  useEffect(() => {
    if (!on) { setC({ messages: 0, notifications: 0, handle: null }); return; }
    let alive = true;
    const load = () => { if (document.visibilityState === 'visible') api.get<Counts>('/api/community/counts').then((r) => alive && setC(r)).catch(() => {}); };
    load();
    const t = window.setInterval(load, 60000);
    const ev = () => load();
    window.addEventListener('nya:counts', ev);
    return () => { alive = false; window.clearInterval(t); window.removeEventListener('nya:counts', ev); };
  }, [on, path]);
  return c;
}

function Search() {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<AnimeCard[] | null>(null);
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const nav = useNavigate();

  // «/» — быстрый переход к поиску
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    const c = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('keydown', k);
    window.addEventListener('mousedown', c);
    return () => {
      window.removeEventListener('keydown', k);
      window.removeEventListener('mousedown', c);
    };
  }, []);

  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) {
      setItems(null);
      return;
    }
    const t = window.setTimeout(() => {
      api
        .get<{ items: AnimeCard[] }>('/api/anime/search' + qs({ q: s, limit: 8 }))
        .then((r) => {
          setItems(r.items);
          setSel(0);
        })
        .catch(() => setItems([]));
    }, 250);
    return () => window.clearTimeout(t);
  }, [q]);

  const go = (a: AnimeCard) => {
    setOpen(false);
    setQ('');
    input.current?.blur();
    nav('/anime/' + a.url);
  };

  return (
    <div className="search" ref={box}>
      <label>
        <I.search size={16} style={{ color: 'var(--muted-2)', flexShrink: 0 }} />
        <input
          ref={input}
          value={q}
          placeholder="Найти аниме"
          aria-label="Поиск аниме"
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!items?.length) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
            if (e.key === 'Enter') go(items[sel]);
            if (e.key === 'Escape') setOpen(false);
          }}
        />
        {!q ? <kbd>/</kbd> : null}
      </label>
      {open && items ? (
        <div className="search-pop" role="listbox" aria-label="Результаты поиска">
          {items.length ? (
            items.map((a, i) => (
              <a
                key={a.id}
                href={'/anime/' + a.url}
                className={i === sel ? 'sel' : ''}
                role="option"
                aria-selected={i === sel}
                onMouseEnter={() => setSel(i)}
                onClick={(e) => { e.preventDefault(); go(a); }}
              >
                <img src={a.poster || ''} alt="" />
                <div className="grow">
                  <div className="t clamp2">{a.title}</div>
                  <div className="s">{[a.kind, a.year, a.status].filter(Boolean).join(' · ')}</div>
                </div>
              </a>
            ))
          ) : (
            <div style={{ padding: 16, color: 'var(--muted)', fontSize: 15 }}>Ничего не нашлось. Попробуй другое название или английское.</div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function UserMenu({ handle }: { handle: string | null }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  useEffect(() => {
    const c = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', c);
    return () => window.removeEventListener('mousedown', c);
  }, []);
  if (!user) return null;
  return (
    <div style={{ position: 'relative' }} ref={ref}>
      <button className="avatar" aria-label="Меню аккаунта" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {Array.from(user.name || user.login)[0]?.toUpperCase()}
      </button>
      {open ? (
        <div className="menu" onClick={() => setOpen(false)}>
          <div className="who">{user.name}{user.role === 'admin' ? ' · админ' : ''}</div>
          <Link to={handle ? '/u/' + handle : '/profile'}>{handle ? 'Мой профиль' : 'Создать профиль'}</Link>
          <Link to="/profile">Настройки профиля</Link>
          <Link to="/settings">Настройки и Telegram</Link>
          <Link to="/import">Импорт списка</Link>
          <button onClick={async () => { await logout(); nav('/'); }}>Выйти</button>
        </div>
      ) : null}
    </div>
  );
}
