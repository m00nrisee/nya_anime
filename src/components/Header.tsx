import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import type { AnimeCard } from '../../shared/types';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { I, useToast } from './ui';
import { useNoticePopups } from '../lib/noticePopups';
import { t as tr } from '../lib/i18n';
import { setPrefs } from '../lib/prefs';

/** Четыре раздела; внутри — вкладки. tab.also — адреса, при которых вкладка тоже активна. */
type Tab = { to: string; label: string; priv?: boolean; exact?: boolean; also?: string[] };
type Section = { key: string; label: string; tabs: Tab[]; also?: string[] };
export const SECTIONS: Section[] = [
  { key: 'find', label: 'Каталог', tabs: [
    { to: '/catalog', label: 'Все', exact: true }, { to: '/catalog/ongoing', label: 'Онгоинги' }, { to: '/catalog/announces', label: 'Анонсы' }, { to: '/season', label: 'Сезон' },
    { to: '/top', label: 'Топ', also: ['/top100'] }, { to: '/genres', label: 'Жанры' }, { to: '/franchises', label: 'Франшизы', also: ['/guides'] }, { to: '/quiz', label: 'Подбор', also: ['/swipe'] },
  ] },
  { key: 'week', label: 'Расписание', tabs: [{ to: '/calendar', label: 'Расписание' }, { to: '/reports', label: 'Сводка недели', priv: true }] },
  { key: 'mine', label: 'Мой список', tabs: [
    { to: '/tracker', label: 'Трекер', priv: true }, { to: '/plan', label: 'План', priv: true }, { to: '/collections', label: 'Подборки', priv: true, also: ['/tops'] },
    { to: '/history', label: 'История', priv: true, also: ['/wrapped', '/journal'] }, { to: '/challenges', label: 'Челленджи', priv: true }, { to: '/cemetery', label: 'Кладбище', priv: true },
  ], also: ['/import'] },
  { key: 'people', label: 'Сообщество', tabs: [
    { to: '/community', label: 'Обсуждения' }, { to: '/rooms', label: 'Комнаты' }, { to: '/news', label: 'Публикации' }, { to: '/people', label: 'Люди', also: ['/u/'] }, { to: '/clubs', label: 'Клубы' }, { to: '/tierlists', label: 'Тир-листы' }, { to: '/charweek', label: 'Персонаж недели' }, { to: '/messages', label: 'Сообщения', priv: true },
  ], also: ['/notifications', '/rooms/'] },
];
export const tabActive = (t: Tab, path: string) =>
  path === t.to || (!t.exact && path.startsWith(t.to + '/')) || !!t.also?.some((p) => path === p || path.startsWith(p.endsWith('/') ? p : p + '/'));
export const inSection = (s: Section, path: string) => s.tabs.some((t) => tabActive(t, path)) || !!s.also?.some((p) => path.startsWith(p));

const SECTION_ICON: Record<string, (p: { size?: number }) => React.ReactNode> = {
  find: (p) => <I.compass {...p} />, week: (p) => <I.calendar {...p} />, mine: (p) => <I.bookmark {...p} />, people: (p) => <I.users {...p} />,
};

export function Header() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const sections = SECTIONS.map((s) => ({ ...s, tabs: s.tabs.filter((t) => !t.priv || user) })).filter((s) => s.tabs.length);
  const current = sections.find((s) => inSection(s, pathname));
  const counts = useCounts(!!user, pathname);
  const toast = useToast();
  const go = useNavigate();
  const popup = useCallback((_n: unknown, d: { text: string; to: string }) => toast({ text: d.text, kind: 'info', action: { label: tr('Открыть'), run: () => go(d.to) } }), [toast, go]);
  useNoticePopups(counts.lastNotice, !!user, popup);
  const [drawer, setDrawer] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => { setDrawer(false); setSearchOpen(false); }, [pathname]);
  return (
    <>
      <header className={'wrap header' + (searchOpen ? ' searching' : '')}>
        <button className="icon-btn ghost burger" aria-label={tr('Открыть меню')} aria-expanded={drawer} onClick={() => setDrawer(true)}><I.menu size={20} /></button>
        <Link to="/" className="logo" aria-label="Nya Anime, на главную">
          Nya<span>.</span>
        </Link>
        <nav className="nav" aria-label={tr('Разделы')}>
          <NavLink to="/" end>Главная</NavLink>
          {sections.map((s) => (
            <Link key={s.key} to={s.tabs[0].to} className={current?.key === s.key ? 'active' : undefined} aria-current={current?.key === s.key ? 'true' : undefined}>
              {tr(s.label)}
            </Link>
          ))}
          <NavLink to="/random" className="nav-random" title={tr('Случайный тайтл')}><I.shuffle size={15} />{tr('Случайное')}</NavLink>
        </nav>
        <Search open={searchOpen} setOpen={setSearchOpen} />
        <button className="icon-btn ghost search-toggle" aria-label={tr('Поиск аниме')} onClick={() => setSearchOpen(true)}><I.search size={19} /></button>
        {user ? (
          <div className="row hdr-user" style={{ gap: 6 }}>
            <Link to="/notifications" className="icon-btn hdr-ico" title={tr('Уведомления')} aria-label={'Уведомления' + (counts.notifications ? ', новых: ' + counts.notifications : '')}>
              <I.bell size={18} />{counts.notifications ? <b className="dot-count">{counts.notifications > 99 ? '99+' : counts.notifications}</b> : null}
            </Link>
            <Link to="/messages" className="icon-btn hdr-ico hide-phone" title={tr('Сообщения')} aria-label={'Сообщения' + (counts.messages ? ', непрочитанных: ' + counts.messages : '')}>
              <I.chat size={18} />{counts.messages ? <b className="dot-count">{counts.messages > 99 ? '99+' : counts.messages}</b> : null}
            </Link>
            <UserMenu handle={counts.handle} avatar={counts.avatar ?? null} />
          </div>
        ) : (
          <div className="row hdr-user" style={{ gap: 8 }}>
            <Link to="/login" className="btn ghost sm">{tr('Войти')}</Link>
            <Link to="/register" className="btn primary sm hide-phone">{tr('Регистрация')}</Link>
          </div>
        )}
      </header>
      {current && current.tabs.length > 1 ? (
        <nav className="wrap subnav" aria-label={tr(current.label)}>
          {current.tabs.map((t) => (
            <Link key={t.to} to={t.to} className={tabActive(t, pathname) ? 'active' : undefined} aria-current={tabActive(t, pathname) ? 'page' : undefined}>
              {tr(t.label)}
              {t.to === '/people' && counts.requests ? <b className="tab-badge">{counts.requests}</b> : null}
              {t.to === '/messages' && counts.messages ? <b className="tab-badge">{counts.messages}</b> : null}
            </Link>
          ))}
        </nav>
      ) : null}
      {drawer ? <Drawer sections={sections} current={current?.key} path={pathname} counts={counts} onClose={() => setDrawer(false)} /> : null}
      <nav className="tabbar" aria-label={tr('Разделы')}>
        <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : undefined)}><I.home size={21} /><span>Главная</span></NavLink>
        {sections.map((s) => (
          <Link key={s.key} to={s.tabs[0].to} className={current?.key === s.key ? 'active' : undefined} aria-current={current?.key === s.key ? 'true' : undefined}>
            {SECTION_ICON[s.key]?.({ size: 21 })}<span>{tr(s.key === 'mine' ? 'Мой список' : s.label)}</span>
            {s.key === 'people' && (counts.messages || counts.requests) ? <b className="dot-count">{Math.min(99, counts.messages + (counts.requests ?? 0))}</b> : null}
          </Link>
        ))}
      </nav>
    </>
  );
}

/** Боковое меню для планшета и телефона: все разделы с вкладками и ссылки аккаунта. */
function Drawer({ sections, current, path, counts, onClose }: { sections: Section[]; current?: string; path: string; counts: Counts; onClose: () => void }) {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    const o = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    box.current?.querySelector<HTMLElement>('a, button')?.focus();
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = o; };
  }, [onClose]);
  return (
    <div className="drawer-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="drawer" role="dialog" aria-modal="true" aria-label={tr('Меню')}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Link to="/" className="logo">Nya<span>.</span></Link>
          <button className="icon-btn sm" aria-label={tr('Закрыть меню')} onClick={onClose}><I.x size={15} /></button>
        </div>
        {user ? (
          <Link to={counts.handle ? '/u/' + counts.handle : '/profile'} className="drawer-me">
            <HeaderAvatar avatar={counts.avatar ?? null} name={user.name || user.login} size={44} />
            <span className="col" style={{ gap: 2, minWidth: 0 }}><b className="ellipsis">{user.name}</b><span className="faint" style={{ fontSize: 13 }}>{counts.handle ? '@' + counts.handle : 'Создать профиль'}</span></span>
          </Link>
        ) : (
          <div className="row" style={{ gap: 8 }}><Link to="/login" className="btn ghost grow">{tr('Войти')}</Link><Link to="/register" className="btn primary grow">{tr('Регистрация')}</Link></div>
        )}
        <nav className="col" style={{ gap: 14 }} aria-label={tr('Разделы')}>
          <NavLink to="/" end className="drawer-link"><I.home size={18} />Главная</NavLink>
          <NavLink to="/random" className="drawer-link"><I.shuffle size={18} />{tr('Случайное')}</NavLink>
          {sections.map((s) => (
            <div key={s.key} className="col" style={{ gap: 2 }}>
              <span className={'drawer-sec' + (current === s.key ? ' on' : '')}>{SECTION_ICON[s.key]?.({ size: 17 })}{tr(s.label)}</span>
              {s.tabs.map((t) => <Link key={t.to} to={t.to} className={'drawer-tab' + (tabActive(t, path) ? ' active' : '')} aria-current={tabActive(t, path) ? 'page' : undefined}>{tr(t.label)}{t.to === '/people' && counts.requests ? <b className="drawer-badge">{counts.requests}</b> : null}{t.to === '/messages' && counts.messages ? <b className="drawer-badge">{counts.messages}</b> : null}</Link>)}
            </div>
          ))}
        </nav>
        {user ? (
          <div className="col drawer-foot">
            <Link to="/notifications" className="drawer-link"><I.bell size={18} />Уведомления{counts.notifications ? <b className="drawer-badge">{counts.notifications}</b> : null}</Link>
            <Link to="/profile" className="drawer-link"><I.user size={18} />{tr('Настройки профиля')}</Link>
            <Link to="/settings" className="drawer-link"><I.gear size={18} />{tr('Настройки и Telegram')}</Link>
            <button className="drawer-link" onClick={async () => { onClose(); await logout(); nav('/'); }}><I.logout size={18} />{tr('Выйти')}</button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function HeaderAvatar({ avatar, name, size = 36 }: { avatar: string | null; name: string; size?: number }) {
  if (avatar) return <img className="hdr-ava" src={avatar} alt="" style={{ width: size, height: size }} />;
  return <span className="hdr-ava letter" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }} aria-hidden="true">{Array.from(name || 'N')[0]?.toUpperCase()}</span>;
}

type Counts = { messages: number; notifications: number; requests?: number; lastNotice?: number; handle: string | null; avatar?: string | null };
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

function Search({ open: shown, setOpen: setShown }: { open: boolean; setOpen: (v: boolean) => void }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<AnimeCard[] | null>(null);
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const nav = useNavigate();

  // «/» и Ctrl+K (⌘K) — быстрый переход к поиску
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const cmdK = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K' || e.code === 'KeyK');
      if (cmdK || (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable)) {
        e.preventDefault();
        setShown(true);
        input.current?.focus();
        input.current?.select();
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
    setShown(false);
    nav('/anime/' + a.url);
  };
  // На телефоне поиск раскрывается поверх шапки
  useEffect(() => { if (shown) input.current?.focus(); }, [shown]);

  return (
    <div className={'search' + (shown ? ' shown' : '')} ref={box}>
      <label>
        <I.search size={16} style={{ color: 'var(--muted-2)', flexShrink: 0 }} />
        <input
          ref={input}
          value={q}
          placeholder={tr('Найти аниме')}
          aria-label={tr('Поиск аниме')}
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
            if (e.key === 'Escape') { setOpen(false); setShown(false); }
          }}
        />
        {!q ? <kbd>/</kbd> : null}
        <button type="button" className="icon-btn sm ghost search-close" aria-label={tr('Закрыть поиск')} onClick={() => { setShown(false); setOpen(false); setQ(''); }}><I.x size={14} /></button>
      </label>
      {open && items ? (
        <div className="search-pop" role="listbox" aria-label={tr('Результаты поиска')}>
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

function UserMenu({ handle, avatar }: { handle: string | null; avatar: string | null }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  useEffect(() => {
    if (!open) return;
    const c = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', c);
    window.addEventListener('keydown', k);
    return () => { window.removeEventListener('mousedown', c); window.removeEventListener('keydown', k); };
  }, [open]);
  if (!user) return null;
  return (
    <div style={{ position: 'relative' }} ref={ref}>
      <button className="avatar" aria-label={tr('Меню аккаунта')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <HeaderAvatar avatar={avatar} name={user.name || user.login} />
      </button>
      {open ? (
        <div className="menu" role="menu" onClick={() => setOpen(false)}>
          <div className="who row" style={{ gap: 10 }}>
            <HeaderAvatar avatar={avatar} name={user.name || user.login} size={34} />
            <span className="col" style={{ gap: 1, minWidth: 0 }}><b className="ellipsis" style={{ color: 'var(--text)' }}>{user.name}</b><span className="faint" style={{ fontSize: 12 }}>{handle ? '@' + handle : tr(user.role === 'admin' ? 'администратор' : 'без профиля')}</span></span>
          </div>
          <Link role="menuitem" to={handle ? '/u/' + handle : '/profile'}><I.user size={16} />{tr(handle ? 'Мой профиль' : 'Создать профиль')}</Link>
          <Link role="menuitem" to="/profile"><I.edit size={16} />{tr('Настройки профиля')}</Link>
          <Link role="menuitem" to="/settings"><I.gear size={16} />{tr('Настройки и Telegram')}</Link>
          <Link role="menuitem" to="/import"><I.upload size={16} />{tr('Импорт списка')}</Link>
          <Link role="menuitem" to="/notifications"><I.bell size={16} />{tr('Уведомления')}</Link>
          <Link role="menuitem" to="/settings#s-look"><I.sparkle size={16} />{tr('Оформление и язык')}</Link>
          <Link role="menuitem" to="/settings#s-security"><I.lock size={16} />{tr('Безопасность входа')}</Link>
          <button role="menuitem" onClick={() => setPrefs({ theme: document.documentElement.dataset.theme === 'light' ? 'dark' : 'light' })}><I.eye size={16} />{tr(document.documentElement.dataset.theme === 'light' ? 'Тёмная тема' : 'Светлая тема')}</button>
          <hr />
          <button role="menuitem" className="danger" onClick={async () => { await logout(); nav('/'); }}><I.logout size={16} />{tr('Выйти')}</button>
        </div>
      ) : null}
    </div>
  );
}
