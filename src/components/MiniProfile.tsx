import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import type { ProfileCard } from '../../shared/profileCard';
import { api } from '../lib/api';
import { ago } from '../lib/format';
import { Badge } from './Achievements';
import { Avatar } from './Avatar';
import { OwnerBadge } from './OwnerBadge';
import { I } from './ui';
import './miniprofile.css';

const nf = new Intl.NumberFormat('ru-RU');

/** Мини-профиль: баннер, имя, до трёх чисел и значков, «смотрит сейчас». Используется во всплывающей карточке и в предпросмотре настроек. */
export function ProfileCardView({ c, link = true }: { c: ProfileCard; link?: boolean }) {
  const style = c.accent ? ({ '--mp-accent': c.accent } as CSSProperties) : undefined;
  const name = link ? <Link className="mp-name" to={'/u/' + c.handle}>{c.displayName}</Link> : <span className="mp-name">{c.displayName}</span>;
  const rel = c.viewer.own ? 'это ты' : c.viewer.mutual ? 'друзья' : c.viewer.incoming ? 'хочет дружить' : c.viewer.following ? 'заявка отправлена' : null;
  return (
    <div className={'mp-card' + (c.accent ? ' tinted' : '')} style={style}>
      <div className="mp-banner" aria-hidden="true">{c.banner ? <img src={c.banner} alt="" loading="lazy" decoding="async" /> : null}</div>
      <div className="mp-body">
        <div className="mp-top">
          <span className="mp-ava"><Avatar a={c} size={56} />{c.online?.online ? <span className="mp-dot" title="Сейчас на сайте" /> : null}</span>
          {c.level ? <span className="mp-level" title={c.level.title}><b>{c.level.level}</b>ур.</span> : null}
        </div>
        <div className="mp-id">
          <span className="row" style={{ gap: 6, minWidth: 0 }}>{name}{c.badge === 'owner' ? <OwnerBadge small /> : null}</span>
          <span className="mp-sub">@{c.handle}{c.online && !c.online.online && c.online.lastSeen ? ' · был(а) ' + ago(c.online.lastSeen) : c.online?.online ? ' · на сайте' : ''}{rel ? ' · ' + rel : ''}</span>
        </div>
        {c.bio ? <p className="mp-bio">{c.bio}</p> : null}
        {c.stats.length ? (
          <dl className="mp-stats">
            {c.stats.map((s) => <div key={s.id}><dt>{s.label}</dt><dd>{nf.format(s.value)}</dd></div>)}
          </dl>
        ) : null}
        {c.badges.length || c.watching ? (
          <div className="mp-foot">
            {c.badges.length ? <span className="mp-badges">{c.badges.map((b) => <span key={b.id} title={b.title}><Badge a={b} size={30} /></span>)}</span> : null}
            {c.watching ? (
              <span className="mp-watch" title={c.watching.title}>
                {c.watching.poster ? <img src={c.watching.poster} alt="" loading="lazy" /> : <I.play size={12} />}
                <span className="col" style={{ minWidth: 0 }}><span className="mp-watch-k">смотрит · {c.watching.episode}{c.watching.total ? ' из ' + c.watching.total : ''}</span><span className="mp-watch-t">{c.watching.title}</span></span>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

const cache = new Map<string, Promise<ProfileCard | null>>();
const load = (h: string) => {
  let p = cache.get(h);
  if (!p) {
    p = api.get<ProfileCard>('/api/social/card/' + encodeURIComponent(h)).catch(() => null);
    cache.set(h, p);
    setTimeout(() => cache.delete(h), 120_000);
  }
  return p;
};
/** Сбросить карточку из кэша — после изменения своих настроек. */
export const forgetCard = (h: string) => cache.delete(h);

const HANDLE = /^\/u\/([A-Za-z0-9_-]{3,24})\/?$/;
/** Ссылки, у которых карточка не нужна: шапка, меню, списки людей (там баннер прямо в карточке) и сама карточка. */
const SKIP = '[data-nocard], .mp-pop, header, nav, .social-people, .social-person';

/** Карточки при наведении на любую ссылку на профиль. Только для мыши — на телефоне ссылка просто открывает профиль. */
export default function HoverCards() {
  const [state, setState] = useState<{ card: ProfileCard; x: number; y: number; up: boolean } | null>(null);
  const showT = useRef(0), hideT = useRef(0), current = useRef<HTMLAnchorElement | null>(null);
  const loc = useLocation();
  useEffect(() => setState(null), [loc.pathname]);
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const hide = (ms = 180) => { clearTimeout(showT.current); clearTimeout(hideT.current); hideT.current = window.setTimeout(() => { current.current = null; setState(null); }, ms); };
    const over = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || !(t instanceof Element)) return;
      if (t.closest('.mp-pop')) { clearTimeout(hideT.current); return; }
      const a = t.closest('a[href^="/u/"]') as HTMLAnchorElement | null;
      if (!a || a.closest(SKIP)) return;
      const m = HANDLE.exec(a.getAttribute('href') || '');
      if (!m) return;
      clearTimeout(hideT.current);
      if (current.current === a) return;
      current.current = a;
      clearTimeout(showT.current);
      showT.current = window.setTimeout(async () => {
        const card = await load(m[1]);
        if (!card || current.current !== a || !a.isConnected) return;
        const r = a.getBoundingClientRect();
        const W = 320, H = 300;
        const x = Math.max(8, Math.min(window.innerWidth - W - 8, r.left + r.width / 2 - W / 2));
        const up = r.bottom + H + 12 > window.innerHeight && r.top > H + 12;
        setState({ card, x, y: up ? r.top - 8 : r.bottom + 8, up });
      }, 420);
    };
    const out = (e: PointerEvent) => {
      const t = e.target as Element | null, to = e.relatedTarget as Element | null;
      if (!t || !(t instanceof Element)) return;
      const from = t.closest('.mp-pop') || (current.current && current.current.contains(t) ? current.current : null);
      if (!from) return;
      if (to && to instanceof Element && (to.closest('.mp-pop') || (current.current && current.current.contains(to)))) return;
      hide();
    };
    const away = () => hide(0);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(0); };
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerout', out);
    window.addEventListener('scroll', away, { passive: true, capture: true });
    window.addEventListener('keydown', key);
    window.addEventListener('blur', away);
    return () => {
      clearTimeout(showT.current); clearTimeout(hideT.current);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerout', out);
      window.removeEventListener('scroll', away, { capture: true });
      window.removeEventListener('keydown', key);
      window.removeEventListener('blur', away);
    };
  }, []);
  if (!state) return null;
  return createPortal(
    <div className={'mp-pop' + (state.up ? ' up' : '')} role="dialog" aria-label={'Мини-профиль ' + state.card.displayName} style={{ left: state.x, top: state.y }}>
      <ProfileCardView c={state.card} />
    </div>,
    document.body,
  );
}
