// Окно-поздравление: всплывает, когда открыто новое достижение (обычное или секретное).
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FreshAchievement } from '../../shared/fun';
import { MAX_TIER, TIER_NAME, type Tier } from '../../shared/achievements';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Badge } from './Achievements';
import { BadgeArt, SECRET_GLYPH } from './badgeArt';
import type { SecretId } from '../../shared/fun';
import './fun.css';

const CONFETTI = ['#ff5a6e', '#ffc94d', '#2fd58a', '#5aa9ff', '#9c73ff', '#ff8a98'];

export default function Celebration() {
  const { user } = useAuth();
  const [queue, setQueue] = useState<FreshAchievement[]>([]);
  const busy = useRef(false);
  const check = useCallback(async () => {
    if (busy.current || document.visibilityState === 'hidden') return;
    busy.current = true;
    try {
      const r = await api.get<{ items: FreshAchievement[] }>('/api/achievements/fresh');
      if (r.items.length) setQueue((q) => { const ids = new Set(q.map((x) => x.id)); return [...q, ...r.items.filter((x) => !ids.has(x.id))]; });
    } catch { /* тихо: поздравление не важнее страницы */ } finally { busy.current = false; }
  }, []);
  useEffect(() => {
    if (!user) return;
    const first = window.setTimeout(check, 2500);
    const t = window.setInterval(check, 60_000);
    window.addEventListener('nya:counts', check);
    return () => { window.clearTimeout(first); window.clearInterval(t); window.removeEventListener('nya:counts', check); };
  }, [user, check]);
  const cur = queue[0];
  const close = useCallback(() => {
    if (!cur) return;
    api.post('/api/achievements/fresh', { upTo: cur.id }).catch(() => {});
    setQueue((q) => q.slice(1));
  }, [cur]);
  useEffect(() => {
    if (!cur) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter') close(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [cur, close]);
  if (!cur) return null;
  const tier = Math.min(MAX_TIER, Math.max(1, cur.tier)) as Tier;
  const pieces = Array.from({ length: 44 }, (_, i) => i);
  return createPortal(
    <div className="celebrate" role="dialog" aria-modal="true" aria-labelledby="celebrate-t" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div key={cur.id} className="confetti" aria-hidden="true">
        {pieces.map((i) => <i key={i} style={{ left: ((i * 53) % 100) + '%', background: CONFETTI[i % CONFETTI.length], animationDelay: ((i * 37) % 90) / 100 + 's', animationDuration: 2.2 + ((i * 13) % 14) / 10 + 's', ['--dx' as string]: ((i * 29) % 160) - 80 + 'px', ['--r' as string]: (i * 47) % 360 + 'deg' }} />)}
      </div>
      <div key={cur.id} className={'celebrate-card tier-' + (cur.secret ? 'secret' : tier)}>
        <div className="celebrate-glow" aria-hidden="true" />
        <span className="celebrate-kicker">{cur.secret ? 'Секретное достижение' : 'Новое достижение'}</span>
        <div className="celebrate-badge">
          {cur.secret ? <BadgeArt glyph={SECRET_GLYPH[cur.achId.replace('secret:', '') as SecretId] ?? null} tier={6} secret size={128} label={cur.title} /> : <Badge a={{ id: cur.achId as never, tier, title: cur.title }} size={128} />}
        </div>
        <h2 id="celebrate-t">{cur.title}</h2>
        <p className="celebrate-sub">{cur.secret ? cur.text : `Ступень «${TIER_NAME[tier]}» — так держать!`}</p>
        <div className="row" style={{ gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button className="btn primary" autoFocus onClick={close}>Круто!</button>
        </div>
        {queue.length > 1 ? <span className="faint celebrate-more">и ещё {queue.length - 1}</span> : null}
      </div>
    </div>,
    document.body,
  );
}
