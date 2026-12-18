import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { I, Poster } from './ui';

/** Заголовок страницы: название, число и действия справа. */
export function PageHead({ title, count, side }: { title: string; count?: ReactNode; side?: ReactNode }) {
  return (
    <div className="page-head">
      <h1>{title}</h1>
      {count !== undefined && count !== null ? <span className="count">{count}</span> : null}
      {side ? <div className="side">{side}</div> : null}
    </div>
  );
}

/** Заголовок блока: название со стрелкой-ссылкой и действия справа. */
export function SecHead({ title, to, count, side }: { title: string; to?: string; count?: ReactNode; side?: ReactNode }) {
  return (
    <div className="sec-head">
      <h2>{to ? <Link to={to}>{title}<I.right size={18} /></Link> : title}</h2>
      {count !== undefined && count !== null ? <span className="muted" style={{ fontSize: 14 }}>{count}</span> : null}
      {side ? <div className="side">{side}</div> : null}
    </div>
  );
}

/** Карточка-панель: постер, строка про серию, полное название, факты и кнопки. */
export function PCard({ to, poster, title, ep, hot, meta, badge, badgeL, progress, actions, ring }: {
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
}) {
  return (
    <article className="pcard" style={ring ? { boxShadow: 'inset 0 0 0 2px var(--accent)' } : undefined}>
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
  v ? <><I.star size={12} style={{ color: 'var(--yellow)' }} />{v.toFixed(1)}</> : null;

/** Вкладки-ссылки внутри раздела: одна страница, несколько видов (например, «Подборки»: коллекции и топы). */
export function TabLinks({ tabs, label }: { tabs: { to: string; label: string }[]; label: string }) {
  const { pathname } = useLocation();
  return (
    <nav className="seg" aria-label={label}>
      {tabs.map((t) => {
        const on = pathname === t.to || pathname.startsWith(t.to + '/');
        return <Link key={t.to} to={t.to} className="seg-link" aria-current={on ? 'page' : undefined}>{t.label}</Link>;
      })}
    </nav>
  );
}
export const PICKS_TABS = [{ to: '/collections', label: 'Коллекции' }, { to: '/tops', label: 'Топы от ИИ' }];
export const HISTORY_TABS = [{ to: '/history', label: 'Просмотры' }, { to: '/wrapped', label: 'Итоги года' }];
