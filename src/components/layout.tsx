import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { I, Poster } from './ui';
import { t } from '../lib/i18n';

/** Заголовок страницы: название, число и действия справа. */
export function PageHead({ title, count, side }: { title: string; count?: ReactNode; side?: ReactNode }) {
  return (
    <div className="page-head">
      <h1>{t(title)}</h1>
      {count !== undefined && count !== null ? <span className="count">{count}</span> : null}
      {side ? <div className="side">{side}</div> : null}
    </div>
  );
}

/** Заголовок блока: название со стрелкой-ссылкой и действия справа. */
/** Спокойные оттенки для значков заголовков: различать блоки, не раскрашивая сайт. */
export type Tone = 'accent' | 'amber' | 'blue' | 'green' | 'violet';
export function SecHead({ title, to, count, side, icon, tone = 'accent' }: { title: string; to?: string; count?: ReactNode; side?: ReactNode; icon?: ReactNode; tone?: Tone }) {
  return (
    <div className="sec-head">
      {icon ? <span className={'sec-ico t-' + tone} aria-hidden="true">{icon}</span> : null}
      <h2>{to ? <Link to={to}>{t(title)}<I.right size={18} /></Link> : t(title)}</h2>
      {count !== undefined && count !== null ? <span className="muted" style={{ fontSize: 14 }}>{count}</span> : null}
      {side ? <div className="side">{side}</div> : null}
    </div>
  );
}

/** Карточка-панель: постер, строка про серию, полное название, факты и кнопки. */
export function PCard({ to, poster, title, ep, hot, meta, badge, badgeL, progress, actions, ring, onHide, hideLabel }: {
  to: string;
  poster: string | null | undefined;
  title: string;
  ep?: ReactNode;
  hot?: boolean;
  meta?: ReactNode;
  badge?: ReactNode;
  badgeL?: ReactNode;
  progress?: number;
  actions?: ReactNode;
  ring?: boolean;
  /** Кнопка «скрыть» в углу постера (например, «Не рекомендовать»). */
  onHide?: () => void;
  hideLabel?: string;
}) {
  return (
    <article className="pcard" style={ring ? { boxShadow: 'inset 0 0 0 2px var(--accent)' } : undefined}>
      {onHide ? <button className="pcard-hide" aria-label={`${hideLabel ?? 'Скрыть'}: ${title}`} data-tip={hideLabel ?? 'Скрыть'} onClick={onHide}><I.x size={14} /></button> : null}
      <Link to={to} className="pimg" tabIndex={-1} aria-hidden="true">
        <Poster src={poster} alt="" />
        {badge ? <span className="chip badge">{badge}</span> : null}
        {badgeL}
        {progress !== undefined ? <span className="bar-under"><i style={{ width: `${Math.max(0, Math.min(100, progress * 100))}%` }} /></span> : null}
      </Link>
      <div className="pbody">
        {ep ? <span className={'pe' + (hot ? ' hot' : '')}>{ep}</span> : null}
        <Link to={to} className="pt">{title}</Link>
        {meta ? <span className="pm">{meta}</span> : null}
        {actions ? <div className="pact">{actions}</div> : null}
      </div>
    </article>
  );
}

export const Rating = ({ v }: { v: number | null | undefined }) =>
  v ? <span className="x-rating row" style={{ gap: 4 }}><I.star size={12} style={{ color: 'var(--yellow)' }} />{v.toFixed(1)}</span> : null;

/** Вкладки-ссылки внутри раздела: одна страница, несколько видов (например, «Подборки»: коллекции и топы). */
export function TabLinks({ tabs, label }: { tabs: { to: string; label: string }[]; label: string }) {
  const { pathname } = useLocation();
  return (
    <nav className="seg" aria-label={label}>
      {tabs.map((tab) => {
        const on = pathname === tab.to || pathname.startsWith(tab.to + '/');
        return <Link key={tab.to} to={tab.to} className="seg-link" aria-current={on ? 'page' : undefined}>{t(tab.label)}</Link>;
      })}
    </nav>
  );
}
export const PICKS_TABS = [{ to: '/collections', label: 'Коллекции' }, { to: '/tops', label: 'Топы от ИИ' }];
export const HISTORY_TABS = [{ to: '/history', label: 'Просмотры' }, { to: '/journal', label: 'Журнал' }, { to: '/wrapped', label: 'Итоги года' }];

/** Липкая навигация по разделам длинной страницы: подсвечивает раздел, который сейчас на экране. */
/** Какой раздел страницы сейчас на экране. */
function useActiveSection(items: { id: string }[]) {
  const [active, setActive] = useState(items[0]?.id);
  const key = items.map((i) => i.id).join(',');
  useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter((x): x is HTMLElement => !!x);
    if (!els.length) return;
    const onScroll = () => {
      let cur = els[0].id;
      for (const el of els) if (el.getBoundingClientRect().top < 140) cur = el.id;
      if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) cur = els[els.length - 1].id;
      setActive(cur);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return active;
}

const goTo = (id: string) => (e: React.MouseEvent) => {
  e.preventDefault();
  // Свёрнутый блок раскрывается, когда к нему переходят из навигации
  window.dispatchEvent(new CustomEvent('nya:section', { detail: id }));
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (!el) return;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
    history.replaceState(null, '', '#' + id);
  });
};

/**
 * Сворачиваемый блок страницы: по умолчанию закрыт, пользователь открывает сам.
 * Выбор запоминается (store), блок открывается и при переходе к нему из навигации.
 */
/** also — якоря внутри блока (#t-race): переход по такой ссылке тоже раскрывает блок. */
export function Fold({ id, title, icon, hint, store, also, children }: { id: string; title: string; icon?: ReactNode; hint?: ReactNode; store?: string; also?: string[]; children: ReactNode }) {
  const key = store ? 'fold.' + store : '';
  const [open, setOpen] = useState(() => (typeof location !== 'undefined' && (location.hash === '#' + id || !!also?.some((a) => location.hash === '#' + a))) || (!!key && localStorage.getItem(key) === '1'));
  useEffect(() => {
    const f = (e: Event) => { const d = (e as CustomEvent).detail; if (d === id || also?.includes(d)) setOpen(true); };
    window.addEventListener('nya:section', f);
    return () => window.removeEventListener('nya:section', f);
  }, [id]);
  const toggle = () => { const n = !open; setOpen(n); if (key) { try { if (n) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch { /* приватный режим */ } } };
  return (
    <section id={id} className={'fold anchor' + (open ? ' open' : '')}>
      <button type="button" className="fold-head" aria-expanded={open} aria-controls={id + '-body'} onClick={toggle}>
        {icon ? <span className="fold-ico">{icon}</span> : null}
        <span className="fold-title">{t(title)}</span>
        {hint !== undefined && hint !== null ? <span className="fold-hint">{hint}</span> : null}
        <span className="fold-state">{open ? t('Свернуть') : t('Показать')}<I.chevron size={14} /></span>
      </button>
      {open ? <div className="fold-body" id={id + '-body'}>{children}</div> : null}
    </section>
  );
}

type NavItem = { id: string; label: string; count?: ReactNode; icon?: ReactNode };

/**
 * Навигация по блокам страницы.
 * bar — липкая полоса сверху; rail — вертикальный список сбоку (в боковой колонке страницы),
 * а на узком экране — плавающая кнопка внизу с названием текущего блока.
 */
export function SectionNav({ items, side, variant = 'bar', title = 'На этой странице' }: { items: NavItem[]; side?: ReactNode; variant?: 'bar' | 'rail'; title?: string }) {
  const active = useActiveSection(items);
  const [open, setOpen] = useState(false);
  const fab = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!fab.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  // На телефоне плавающая кнопка разделов появляется, когда первый экран прокручен: наверху она закрывала кнопки и счётчик серии
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (variant !== 'rail') return;
    const on = () => setAway(window.scrollY > window.innerHeight * 0.6);
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [variant]);
  if (variant === 'rail') {
    const idx = Math.max(0, items.findIndex((i) => i.id === active));
    const cur = items[idx];
    return (
      <>
        <nav className="sec-rail" aria-label="Разделы страницы">
          <div className="sec-rail-h">{t(title)}</div>
          <div className="sec-rail-list" style={{ ['--rail-i' as string]: idx, ['--rail-n' as string]: items.length }}>
            {items.map((i) => (
              <a key={i.id} href={'#' + i.id} onClick={goTo(i.id)} aria-current={active === i.id ? 'true' : undefined}>
                <span className="sec-rail-ico">{i.icon ?? <span className="sec-rail-dot" />}</span>
                <span className="grow">{t(i.label)}</span>
                {i.count !== undefined && i.count !== null ? <span className="sec-rail-n">{i.count}</span> : null}
              </a>
            ))}
          </div>
        </nav>
        <div ref={fab} className={'sec-fab' + (away || open ? ' on' : '')}>
          {open ? (
            <div className="sec-fab-menu" role="menu">
              {items.map((i) => (
                <a key={i.id} role="menuitem" href={'#' + i.id} aria-current={active === i.id ? 'true' : undefined} onClick={(e) => { setOpen(false); goTo(i.id)(e); }}>
                  <span className="sec-rail-ico">{i.icon ?? <span className="sec-rail-dot" />}</span>{t(i.label)}
                </a>
              ))}
            </div>
          ) : null}
          <button type="button" className="sec-fab-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
            <I.list size={15} /><span>{cur ? t(cur.label) : t('Разделы')}</span><span className="faint">{idx + 1}/{items.length}</span>
          </button>
        </div>
      </>
    );
  }
  return (
    <nav className="sec-nav" aria-label="Разделы страницы">
      <div className="sec-nav-in">
        {items.map((i) => (
          <a key={i.id} href={'#' + i.id} onClick={goTo(i.id)} aria-current={active === i.id ? 'true' : undefined}>
            {t(i.label)}{i.count !== undefined && i.count !== null ? <span className="faint">{i.count}</span> : null}
          </a>
        ))}
        {side ? <div style={{ marginLeft: 'auto' }}>{side}</div> : null}
      </div>
    </nav>
  );
}
