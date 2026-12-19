import { useMemo, useState } from 'react';
import { noteNightEpisode, skippedText } from '../lib/afterPlus';
import { Link, useSearchParams } from 'react-router-dom';
import type { Entry, Status } from '../../shared/types';
import { STATUS_LABEL, STATUS_ORDER } from '../../shared/types';
import { watchLink } from '../lib/watchLink';
import { ErrorBox, I, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { PageHead, PCard } from '../components/layout';

type LooseFav = { animeId: number; title: string; url: string; poster: string | null; kind: string | null; year: number | null };
import { plural, tash } from '../lib/format';
import { Select } from '../components/ds';

type Stats = { counts: Partial<Record<Status, number>>; episodes: number; hours: number; avgScore: number | null; months: { m: string; eps: number; mins: number }[]; genres: { name: string; n: number }[]; today?: number; week?: number[]; streakNow?: number; backlog?: { episodes: number; hours: number; titles: number } };
type Today = { items: { entry: Entry; plan: string }[] };
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

export default function Tracker() {
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Status | 'favorites') || 'watching';
  const [sort, setSort] = useState<'updated' | 'title' | 'score'>('updated');
  const [q, setQ] = useState('');
  const all = useLoad(() => api.get<{ items: Entry[] }>('/api/entries'), []);
  const stats = useLoad(() => api.get<Stats>('/api/stats'), []);
  // Тайтлы только в избранном, без статуса в списке
  const loose = useLoad(() => api.get<{ items: LooseFav[] }>('/api/favorites/only'), []);

  const counts = useMemo(() => {
    const c: Partial<Record<Status, number>> = {};
    for (const e of all.data?.items || []) c[e.status] = (c[e.status] || 0) + 1;
    return c;
  }, [all.data]);
  const list = useMemo(() => {
    let l = (all.data?.items || []).filter((e) => (tab === 'favorites' ? e.favorite : e.status === tab));
    if (q.trim()) l = l.filter((e) => e.title.toLowerCase().includes(q.trim().toLowerCase()));
    if (sort === 'title') l = [...l].sort((a, b) => a.title.localeCompare(b.title, 'ru'));
    if (sort === 'score') l = [...l].sort((a, b) => (b.score || 0) - (a.score || 0));
    return l;
  }, [all.data, tab, sort, q]);

  const patch = (e: Entry) => all.setData((d) => d && { items: d.items.map((x) => (x.animeId === e.animeId ? e : x)) });
  const plus = async (e: Entry) => {
    try {
      const r = await api.post<{ entry: Entry; skippedFillers?: number[] }>(`/api/entries/${e.animeId}/plus`);
      patch(r.entry);
      if (r.entry.status === 'completed') toast(`«${e.title}» досмотрено и перенесено в «Просмотрено»`);
      else { const sk = skippedText(r.skippedFillers); if (sk) toast(sk); }
      const night = noteNightEpisode();
      if (night) toast({ text: night, kind: 'info' });
    } catch (err: any) { toast(err.message); }
  };
  const update = async (e: Entry, p: Partial<{ status: Status; score: number | null }>) => {
    try {
      const r = await api.put<{ entry: Entry }>('/api/entries/' + e.animeId, p);
      patch(r.entry);
      if (p.status) toast(`«${e.title}»: ${STATUS_LABEL[p.status].toLowerCase()}`);
    } catch (err: any) { toast(err.message); }
  };
  const remove = async (e: Entry) => {
    await api.del('/api/entries/' + e.animeId).catch(() => {});
    all.setData((d) => d && { items: d.items.filter((x) => x.animeId !== e.animeId) });
    toast({ text: `«${e.title}» убрано из трекера`, action: { label: 'Вернуть', run: async () => { await api.put('/api/entries/' + e.animeId, { status: e.status, episode: e.episode, score: e.score }); all.reload(); } } });
  };

  return (
    <main className="wrap" style={{ paddingBottom: 64 }}>
      <PageHead
        title="Трекер"
        count={all.data ? all.data.items.length : null}
        side={
          <>
            <label className="search-inline-field"><I.search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти в списке" aria-label="Найти в списке" /></label>
            <Select label="Сортировка" size="sm" value={sort} onChange={(v) => setSort(v as typeof sort)} options={[{ value: 'updated', label: 'Недавние' }, { value: 'title', label: 'По названию' }, { value: 'score', label: 'По оценке' }]} />
          </>
        }
      />
      <div className="side-layout">
      <section className="col" style={{ gap: 14, minWidth: 0 }}>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="seg seg-chips" role="tablist" aria-label="Статус">
            {STATUS_ORDER.map((s) => (
              <button key={s} role="tab" aria-selected={tab === s} onClick={() => setSp({ tab: s }, { replace: true })}>
                {STATUS_LABEL[s]}<span style={{ opacity: 0.6, fontWeight: 700 }}>{counts[s] || 0}</span>
              </button>
            ))}
            <button role="tab" aria-selected={tab === 'favorites'} onClick={() => setSp({ tab: 'favorites' }, { replace: true })}>
              <I.heartFill size={14} style={{ color: tab === 'favorites' ? 'var(--accent)' : 'var(--accent-soft)' }} />Избранное<span style={{ opacity: 0.6, fontWeight: 700 }}>{(all.data?.items || []).filter((e) => e.favorite).length + (loose.data?.items.length ?? 0)}</span>
            </button>
          </div>
        </div>
        {all.error ? <ErrorBox text={all.error} retry={all.reload} /> : null}
        <div className="col" style={{ gap: 8 }}>
          {all.loading && !all.data ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={96} r={14} />) : null}
          {list.map((e) => <Row key={e.animeId} e={e} onPlus={() => plus(e)} onUpdate={(p) => update(e, p)} onRemove={() => remove(e)} />)}
          {tab === 'favorites' && loose.data?.items.length ? (
            <div className="col" style={{ gap: 10, marginTop: list.length ? 14 : 0 }}>
              <span className="sec-sub">Только в избранном · {loose.data.items.length}</span>
              <div className="grid6">
                {loose.data.items.map((f) => <PCard key={f.animeId} to={'/anime/' + f.url} poster={f.poster} title={f.title} meta={[f.kind, f.year].filter(Boolean).join(' · ')} />)}
              </div>
            </div>
          ) : null}
          {all.data && !list.length && !(tab === 'favorites' && loose.data?.items.length) ? (
            <div className="empty">
              {q ? 'Не найдено' : EMPTY[tab]}
              {!q && (tab === 'watching' || tab === 'planned') ? <div style={{ marginTop: 12 }}><Link className="btn ghost sm" to="/top">Топ аниме</Link></div> : null}
            </div>
          ) : null}
        </div>
      </section>
      <aside className="col" style={{ gap: 14, position: 'sticky', top: 16 }}>
        <TodayBox />
        <StatsBox s={stats.data} />
      </aside>
      </div>
    </main>
  );
}

const EMPTY: Record<Status | 'favorites', string> = {
  favorites: 'В избранном пусто — отметь любимые тайтлы сердечком на их странице',
  watching: 'Сейчас ничего не смотришь',
  planned: 'Планов нет',
  completed: 'Пока ничего не досмотрено',
  paused: 'На паузе пусто',
  dropped: 'Брошенного нет',
};

function Row({ e, onPlus, onUpdate, onRemove }: { e: Entry; onPlus: () => void; onUpdate: (p: Partial<{ status: Status; score: number | null }>) => void; onRemove: () => void }) {
  const total = e.episodesTotal || e.episodesAired || 0;
  const aired = e.episodesAired ?? total;
  const ongoing = !e.episodesTotal || aired < e.episodesTotal;
  const fresh = e.status === 'watching' && ongoing ? aired - e.episode : 0;
  return (
    <article className="hcard trk-row" style={{ gridTemplateColumns: '56px minmax(0, 1fr) 140px 120px auto', alignItems: 'center', padding: 10 }}>
      <Link to={'/anime/' + e.url} className="pz" style={{ borderRadius: 8 }} tabIndex={-1} aria-hidden="true"><Poster src={e.poster} alt="" /></Link>
      <div className="col" style={{ gap: 6, minWidth: 0 }}>
        <Link to={'/anime/' + e.url} style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.3, overflowWrap: 'anywhere' }}>{e.title}</Link>
        <div className="row" style={{ gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{e.episode} / {total || '?'}</span>
          <div className="bar grow" style={{ maxWidth: 260 }}><i style={{ width: total ? `${Math.min(100, (e.episode / total) * 100)}%` : 0, background: e.status === 'completed' ? 'var(--green)' : undefined }} /></div>
          {fresh > 0 ? <span className="chip red" style={{ height: 22, fontSize: 11, padding: '0 8px' }}>+{fresh} {plural(fresh, 'новая', 'новые', 'новых')}</span> : null}
        </div>
        {e.dropReason && e.status === 'dropped' ? <span className="faint" style={{ fontSize: 13 }}>{e.dropReason}</span> : null}
      </div>
      <Select<Status> label={'Статус «' + e.title + '»'} size="sm" value={e.status} onChange={(v) => onUpdate({ status: v })} options={STATUS_ORDER.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
      <Select<number> label={'Оценка «' + e.title + '»'} size="sm" value={e.score ?? 0} onChange={(v) => onUpdate({ score: v || null })}
        options={[{ value: 0, label: 'Без оценки' }, ...[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => ({ value: n, label: <span className="row" style={{ gap: 6 }}><I.star size={12} style={{ color: 'var(--yellow)' }} />{n}</span>, text: String(n) }))]} />
      <div className="row" style={{ gap: 6 }}>
        {e.status === 'watching' || e.status === 'paused' ? <button className="btn xs" onClick={onPlus} aria-label="Плюс одна серия" style={{ height: 34, width: 40, padding: 0 }}>+1</button> : null}
        <Link className="btn primary xs" to={watchLink(e.url)} aria-label={'Смотреть «' + e.title + '»'} style={{ height: 34, width: 34, padding: 0 }}><I.play size={12} /></Link>
        <button className="icon-btn" onClick={onRemove} aria-label="Убрать из трекера" title="Убрать из трекера" style={{ width: 34, height: 34 }}><I.trash size={14} /></button>
      </div>
    </article>
  );
}

function TodayBox() {
  const [minutes, setMinutes] = useState(() => Number(localStorage.getItem('today.min')) || 60);
  const [mood, setMood] = useState(() => localStorage.getItem('today.mood') || 'any');
  const r = useLoad(() => api.get<Today>(`/api/today?minutes=${minutes}&mood=${mood}`), [minutes, mood]);
  return (
    <section className="card col" style={{ padding: 16, gap: 12 }}>
      <h2 className="h3">На сегодня</h2>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {[30, 60, 120, 180].map((m) => (
          <button key={m} className="pill-toggle" aria-pressed={minutes === m} onClick={() => { setMinutes(m); localStorage.setItem('today.min', String(m)); }}>
            {m < 60 ? `${m} мин` : `${m / 60} ч`}
          </button>
        ))}
      </div>
      <div className="seg" role="radiogroup" aria-label="Настроение" style={{ display: 'flex' }}>
        {[['any', 'Любое'], ['light', 'Лёгкое'], ['action', 'Экшен'], ['deep', 'Серьёзное']].map(([k, l]) => (
          <button key={k} role="radio" aria-checked={mood === k} onClick={() => { setMood(k); localStorage.setItem('today.mood', k); }} style={{ padding: '0 8px', flex: 1, justifyContent: 'center', fontSize: 12 }}>{l}</button>
        ))}
      </div>
      {r.loading && !r.data ? <Skeleton h={120} /> : null}
      {r.data && !r.data.items.length ? <p className="muted" style={{ margin: 0, fontSize: 13 }}>Пока не из чего выбрать</p> : null}
      {r.data?.items.map(({ entry: e, plan }) => (
        <Link key={e.animeId} to={'/anime/' + e.url} className="row lift" style={{ gap: 12, padding: 8, margin: -8, borderRadius: 14 }}>
          <Poster src={e.poster} alt="" style={{ width: 44, borderRadius: 8, flexShrink: 0 }} />
          <span className="col grow" style={{ gap: 2 }}>
            <span style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.3 }}>{e.title}</span>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>{plan}</span>
          </span>
        </Link>
      ))}
    </section>
  );
}

const WD_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const GOAL_KEY = 'nya.weekGoal';

/** Рабочая панель трекера: что сделано сегодня и за неделю, огонёк серии дней, цель и «хвосты». Витрина для других — в профиле. */
function StatsBox({ s }: { s: Stats | null }) {
  const [goal, setGoal] = useState(() => Math.max(1, Number(localStorage.getItem(GOAL_KEY)) || 14));
  const [editGoal, setEditGoal] = useState(false);
  if (!s) return <Skeleton h={300} r={22} />;
  const months = lastMonths(s.months);
  const max = Math.max(1, ...months.map((m) => m.eps));
  const week = s.week || [0, 0, 0, 0, 0, 0, 0];
  const done = week.reduce((a, b) => a + b, 0);
  const wmax = Math.max(1, ...week);
  const pct = Math.min(1, done / goal);
  const todayIdx = (new Date().getDay() + 6) % 7;
  const R = 30, C = 2 * Math.PI * R;
  const pace = Math.round(months.slice(-3).reduce((n, m) => n + m.eps, 0) / 3);
  const saveGoal = (n: number) => { const v = Math.max(1, Math.min(500, n)); setGoal(v); localStorage.setItem(GOAL_KEY, String(v)); };
  const streak = s.streakNow ?? 0;
  return (
    <section className="card col trk-dash" style={{ padding: 16, gap: 16 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 className="h3">Мой прогресс</h2>
        <span className={'streak-badge' + (streak >= 3 ? ' hot' : streak ? '' : ' off')} title="Дней подряд с просмотром">
          <I.flame size={15} />{streak} {plural(streak, 'день', 'дня', 'дней')}
        </span>
      </div>

      <div className="trk-goal">
        <div className="trk-ring" aria-label={`Цель недели: ${done} из ${goal}`}>
          <svg viewBox="0 0 72 72" aria-hidden="true">
            <circle cx="36" cy="36" r={R} className="lvl-track" />
            <circle cx="36" cy="36" r={R} className="lvl-bar" stroke={pct >= 1 ? 'var(--green, #3ecf8e)' : 'var(--accent)'} strokeDasharray={C} strokeDashoffset={C * (1 - pct)} />
          </svg>
          <span>{pct >= 1 ? <I.check size={20} /> : <><b>{done}</b><small>из {goal}</small></>}</span>
        </div>
        <div className="col" style={{ gap: 4, minWidth: 0, flex: 1 }}>
          <b style={{ fontSize: 15 }}>{pct >= 1 ? 'Цель недели взята' : 'Цель недели'}</b>
          {editGoal ? (
            <div className="row" style={{ gap: 6 }}>
              <button className="icon-btn sm" aria-label="Меньше" onClick={() => saveGoal(goal - 1)}><I.down size={14} /></button>
              <b style={{ minWidth: 28, textAlign: 'center' }}>{goal}</b>
              <button className="icon-btn sm" aria-label="Больше" onClick={() => saveGoal(goal + 1)}><I.up size={14} /></button>
              <button className="link" onClick={() => setEditGoal(false)}>Готово</button>
            </div>
          ) : (
            <span className="muted" style={{ fontSize: 13 }}>{pct >= 1 ? 'Можно поднять планку' : `Ещё ${goal - done} ${plural(goal - done, 'серия', 'серии', 'серий')} до цели`} · <button className="link" onClick={() => setEditGoal(true)}>изменить</button></span>
          )}
          <div className="trk-week" aria-label="Серии по дням этой недели">
            {week.map((n, i) => (
              <span key={i} className={i === todayIdx ? 'now' : i > todayIdx ? 'later' : ''} title={`${WD_SHORT[i]}: ${n}`}>
                <i style={{ height: n ? Math.max(4, (n / wmax) * 26) : 2 }} /><em>{WD_SHORT[i]}</em>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="trk-tiles">
        <div><span className="trk-ico" style={{ ['--c' as string]: '#ff8a98' }}><I.play size={14} /></span><b>{s.today ?? 0}</b><em>сегодня</em></div>
        <div><span className="trk-ico" style={{ ['--c' as string]: '#7fb8ff' }}><I.layers size={14} /></span><b>{(s.backlog?.episodes ?? 0).toLocaleString('ru-RU')}</b><em>серий в хвостах</em></div>
        <div><span className="trk-ico" style={{ ['--c' as string]: '#ffd86b' }}><I.clock size={14} /></span><b>{s.backlog?.hours ?? 0} ч</b><em>до конца «Смотрю»</em></div>
      </div>

      <div className="col" style={{ gap: 8 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>Темп по месяцам</span>
          <span className="faint" style={{ fontSize: 12 }}>≈ {pace} в месяц</span>
        </div>
        <div className="row" role="img" aria-label={'Серий по месяцам: ' + months.map((m) => `${m.label} ${m.eps}`).join(', ')} style={{ alignItems: 'flex-end', gap: 4, height: 80 }}>
          {months.map((m, i) => (
            <div key={m.key} className="col" style={{ flex: 1, alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }} title={`${m.label}: ${m.eps} ${plural(m.eps, 'серия', 'серии', 'серий')}`}>
              <div className="trk-mbar" style={{ height: `${(m.eps / max) * 60}px`, minHeight: m.eps ? 3 : 1, opacity: i === months.length - 1 ? 1 : 0.55 + (i / months.length) * 0.4 }} />
              <span style={{ fontSize: 10, color: 'var(--faint)' }}>{m.label}</span>
            </div>
          ))}
        </div>
      </div>
      <Link className="link" to="/history" style={{ fontSize: 13, alignSelf: 'flex-start' }}>Вся история просмотров</Link>
    </section>
  );
}


function lastMonths(data: Stats['months']) {
  const d = tash(Math.floor(Date.now() / 1000));
  const out = [];
  for (let i = 11; i >= 0; i--) {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    const key = `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}`;
    out.push({ key, label: MONTHS[x.getUTCMonth()], eps: data.find((m) => m.m === key)?.eps || 0 });
  }
  return out;
}
