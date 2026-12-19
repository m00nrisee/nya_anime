import { useEffect, useState, type ReactNode } from 'react';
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
export function SecHead({ title, to, count, side }: { title: string; to?: string; count?: ReactNode; side?: ReactNode }) {
  return (
    <div className="sec-head">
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
export function SectionNav({ items, side }: { items: { id: string; label: string; count?: ReactNode }[]; side?: ReactNode }) {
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
  const go = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (!el) return;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
    history.replaceState(null, '', '#' + id);
  };
  return (
    <nav className="sec-nav" aria-label="Разделы страницы">
      <div className="sec-nav-in">
        {items.map((i) => (
          <a key={i.id} href={'#' + i.id} onClick={go(i.id)} aria-current={active === i.id ? 'true' : undefined}>
            {t(i.label)}{i.count !== undefined && i.count !== null ? <span className="faint">{i.count}</span> : null}
          </a>
        ))}
        {side ? <div style={{ marginLeft: 'auto' }}>{side}</div> : null}
      </div>
    </nav>
  );
}
