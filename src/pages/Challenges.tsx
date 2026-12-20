import type { ChallengeAward, ChallengeProgress } from '../../shared/communityPlus';
import { CHALLENGES } from '../../shared/communityPlus';
import { PageHead } from '../components/layout';
import { ErrorBox, I, Skeleton, useLoad } from '../components/ui';
import { api } from '../lib/api';
import { plural } from '../lib/format';
import '../components/community.css';
import { ChallengeIcon, FI } from '../components/funIcons';
import type { Race } from '../../shared/fun';
import { RaceView } from '../components/FunTitle';
import { Link } from 'react-router-dom';
import { useToast } from '../components/ui';

const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const periodLabel = (p: string) => (/^\d{4}-\d{2}$/.test(p) ? `${MONTHS[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}` : p.replace(/^(\d{4})-W(\d+)$/, '$2-я неделя $1'));

/** Челленджи сезона: прогресс за текущий месяц/неделю и коллекция полученных значков. */
export default function Challenges() {
  const r = useLoad(() => api.get<{ items: ChallengeProgress[]; awards: ChallengeAward[] }>('/api/challenges'), []);
  const left = (t: number) => {
    const d = Math.max(0, Math.ceil((t - Date.now() / 1000) / 86400));
    return d <= 1 ? 'последний день' : `ещё ${d} ${plural(d, 'день', 'дня', 'дней')}`;
  };
  const byKey = new Map(CHALLENGES.map((c) => [c.key, c]));
  const counts = new Map<string, number>();
  for (const a of r.data?.awards ?? []) counts.set(a.key, (counts.get(a.key) ?? 0) + 1);
  return (
    <main className="wrap col" style={{ gap: 20, maxWidth: 900, paddingBottom: 64 }}>
      <PageHead title="Челленджи" count={r.data ? `${r.data.awards.length} ${plural(r.data.awards.length, 'значок', 'значка', 'значков')}` : undefined} />
      <p className="muted" style={{ margin: 0, maxWidth: 640 }}>Небольшие цели на месяц и неделю. Прогресс считается сам — по отметкам серий в трекере. Выполнил — значок остаётся навсегда, а в новом периоде можно взять его снова.</p>
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!r.data && !r.error ? <Skeleton h={260} r={16} /> : null}
      {r.data ? (
        <div className="ch-grid">
          {r.data.items.map((c) => (
            <article key={c.key} className={'ch-card' + (c.done ? ' done' : '')}>
              <span className="ch-icon" aria-hidden="true"><ChallengeIcon k={c.key} size={24} /></span>
              <div className="col grow" style={{ gap: 4, minWidth: 0 }}>
                <b>{c.title}{c.done ? <I.check size={14} style={{ marginLeft: 6, color: 'var(--green)', verticalAlign: '-2px' }} /> : null}</b>
                <span className="muted" style={{ fontSize: 13 }}>{c.text}</span>
                <div className="ch-bar" role="progressbar" aria-valuemin={0} aria-valuemax={c.goal} aria-valuenow={c.value} aria-label={c.title}><i style={{ width: (c.value / c.goal) * 100 + '%' }} /></div>
                <span className="faint" style={{ fontSize: 12 }}>{c.value} из {c.goal} · {c.period === 'month' ? 'этот месяц' : 'эта неделя'}, {c.done ? 'выполнено' : left(c.endsAt)}</span>
              </div>
            </article>
          ))}
        </div>
      ) : null}
      <Races />
      {r.data?.awards.length ? (
        <section className="col" style={{ gap: 12 }}>
          <h2 className="h3" style={{ margin: 0 }}>Полученные значки</h2>
          <div className="ch-badges">
            {[...counts].map(([k, n]) => { const d = byKey.get(k); return d ? <span key={k} className="ch-badge" title={d.text}><span aria-hidden="true" className="ch-badge-ico"><ChallengeIcon k={d.key} size={16} /></span>{d.title}{n > 1 ? <b>×{n}</b> : null}</span> : null; })}
          </div>
          <ul className="ch-log">
            {r.data.awards.slice(0, 30).map((a) => { const d = byKey.get(a.key); return d ? <li key={a.key + a.period}><span aria-hidden="true" className="ch-badge-ico"><ChallengeIcon k={d.key} size={15} /></span>{d.title}<span className="faint"> — {periodLabel(a.period)}</span></li> : null; })}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

/** Гонки с друзьями по тайтлам: идущие, ожидающие ответа и последние завершённые. */
function Races() {
  const toast = useToast();
  const r = useLoad(() => api.get<{ items: Race[] }>('/api/races'), []);
  const act = async (id: number, action: string) => { try { await api.post(`/api/races/${id}/${action}`); r.reload(); } catch (e: any) { toast(e.message); } };
  const items = r.data?.items ?? [];
  return (
    <section id="races" className="col anchor" style={{ gap: 12 }}>
      <h2 className="h3 row" style={{ margin: 0, gap: 8 }}><FI.finish size={18} /> Гонки с друзьями</h2>
      {!r.data ? <Skeleton h={90} r={14} /> : !items.length ? <p className="muted" style={{ margin: 0 }}>Открой страницу тайтла и нажми «Вызвать друга» — победит тот, кто первым досмотрит по времени в плеере.</p> : (
        <div className="race-list">
          {items.map((x) => (
            <div key={x.id} className="card fun-panel" style={{ gap: 10 }}>
              <Link to={'/anime/' + x.anime.url + '#t-race'} className="row" style={{ gap: 10, minWidth: 0 }}><b className="ellipsis">{x.anime.title}</b></Link>
              <RaceView r={x} onAct={act} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
