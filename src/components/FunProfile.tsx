// Профиль: «кто ты как зритель», карта вкуса, аниме-паспорт, любимые персонажи, секретные достижения.
import { Link } from 'react-router-dom';
import type { FavCharItem, Passport, SecretsPage, TasteMap, ViewerProfile } from '../../shared/fun';
import { VIEWER_TYPES } from '../../shared/fun';
import { api } from '../lib/api';
import { plural } from '../lib/format';
import { ErrorBox, Poster, Skeleton, useLoad } from './ui';
import { BadgeArt, SECRET_GLYPH } from './badgeArt';
import { FI, ViewerIcon } from './funIcons';
import './fun.css';

export function ViewerTab({ base, own }: { base: string; own: boolean }) {
  return (
    <div className="col" style={{ gap: 18 }}>
      <div className="fun-two">
        <ViewerCard base={base} own={own} />
        <TasteCard base={base} own={own} />
      </div>
      <PassportCard base={base} />
      <FavCharsCard base={base} own={own} />
    </div>
  );
}

function ViewerCard({ base, own }: { base: string; own: boolean }) {
  const r = useLoad(() => api.get<ViewerProfile>(base + '/viewer'), [base]);
  if (r.error) return <ErrorBox text={r.error} retry={r.reload} />;
  const v = r.data;
  if (!v) return <Skeleton h={220} r={16} />;
  const t = VIEWER_TYPES[v.type];
  const sign = (x: number) => (x > 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
  return (
    <section className={'card fun-panel viewer t-' + v.type}>
      <span className="faint fun-kicker">{own ? 'Кто ты как зритель' : 'Какой это зритель'}</span>
      <div className="viewer-head"><span className="viewer-emoji" aria-hidden="true"><ViewerIcon type={v.type} size={30} /></span><h3>{t.title}</h3></div>
      <p className="muted" style={{ margin: 0 }}>{t.text}</p>
      {v.type !== 'mystery' ? (
        <div className="viewer-stats">
          <div><b>{sign(v.avgDiff)}</b><span className="faint">в среднем к оценке сайта</span></div>
          <div><b>{v.absDiff.toFixed(1).replace('.', ',')}</b><span className="faint">средний разброс</span></div>
          <div><b>{v.rated}</b><span className="faint">{plural(v.rated, 'оценка', 'оценки', 'оценок')} в расчёте</span></div>
        </div>
      ) : null}
      {v.disagree.length ? (
        <div className="col" style={{ gap: 6 }}>
          <span className="faint" style={{ fontSize: 12 }}>Самые большие расхождения с общей оценкой</span>
          {v.disagree.slice(0, 3).map((d) => (
            <Link key={d.url} to={'/anime/' + d.url} className="viewer-dis">
              <Poster src={d.poster} alt="" style={{ width: 30, borderRadius: 5 }} />
              <span className="ellipsis grow">{d.title}</span>
              <b>{d.score}</b><span className="faint">vs {d.site.toFixed(1).replace('.', ',')}</span>
            </Link>
          ))}
        </div>
      ) : null}
      {v.bets.total ? (
        <p className="muted fun-note"><FI.bet size={14} /> Ставок на оценку: {v.bets.total}, в точку — {v.bets.exact}{v.bets.avgMiss != null ? `, промах в среднем ${v.bets.avgMiss.toFixed(1).replace('.', ',')}` : ''}{v.bets.tendency === 'over' ? '. Обычно ждёт большего' : v.bets.tendency === 'under' ? '. Обычно недооценивает' : ''}</p>
      ) : null}
    </section>
  );
}

/** Радар жанров: профиль сплошной заливкой, смотрящий друг — контуром поверх. */
function Radar({ m }: { m: TasteMap }) {
  const n = m.axes.length, R = 92, c = 120;
  const max = Math.max(0.0001, ...m.me, ...(m.them ?? []));
  const pt = (i: number, v: number) => { const a = (Math.PI * 2 * i) / n - Math.PI / 2, r = (v / max) * R; return [c + Math.cos(a) * r, c + Math.sin(a) * r]; };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).join(',')).join(' ');
  return (
    <svg viewBox="0 0 240 240" className="radar" role="img" aria-label={'Жанры: ' + m.axes.join(', ')}>
      {[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={m.axes.map((_, i) => pt(i, max * k).join(',')).join(' ')} className="radar-ring" />)}
      {m.axes.map((_, i) => { const [x, y] = pt(i, max); return <line key={i} x1={c} y1={c} x2={x} y2={y} className="radar-ring" />; })}
      <polygon points={poly(m.me)} className="radar-me" />
      {m.them ? <polygon points={poly(m.them)} className="radar-them" /> : null}
      {m.axes.map((g, i) => { const [x, y] = pt(i, max * 1.2); return <text key={g} x={x} y={y} textAnchor={Math.abs(x - c) < 8 ? 'middle' : x > c ? 'start' : 'end'} dominantBaseline="middle">{g.length > 12 ? g.slice(0, 11) + '…' : g}</text>; })}
    </svg>
  );
}

function TasteCard({ base, own }: { base: string; own: boolean }) {
  const r = useLoad(() => api.get<TasteMap & { total: number }>(base + '/tastemap'), [base]);
  if (r.error) return <ErrorBox text={r.error} retry={r.reload} />;
  const m = r.data;
  if (!m) return <Skeleton h={220} r={16} />;
  return (
    <section className="card fun-panel">
      <span className="faint fun-kicker">Карта вкуса</span>
      {m.axes.length < 3 ? <p className="muted">Нужно хотя бы несколько тайтлов в «Смотрю» и «Просмотрено», чтобы нарисовать карту.</p> : (
        <>
          <Radar m={m} />
          <div className="radar-legend">
            <span><i className="dot-me" />{own ? 'Ты' : 'Профиль'}</span>
            {m.them ? <span><i className="dot-them" />Ты</span> : null}
            {m.overlap != null ? <b className="radar-overlap">Совпадение вкусов {m.overlap}%</b> : !own ? <span className="faint">Наложение своей карты доступно друзьям</span> : null}
          </div>
        </>
      )}
    </section>
  );
}

const KIND_LABEL: Record<string, string> = { tv: 'Сериалы', movie: 'Фильмы', ova: 'OVA', ona: 'ONA', special: 'Спешлы', music: 'Клипы', tv_special: 'ТВ-спешлы' };

function PassportCard({ base }: { base: string }) {
  const r = useLoad(() => api.get<Passport>(base + '/passport'), [base]);
  if (r.error) return <ErrorBox text={r.error} retry={r.reload} />;
  const p = r.data;
  if (!p) return <Skeleton h={160} r={16} />;
  const stamp = (key: string, label: string, n: number, kind: string, i: number) => (
    <span key={key} className={'stamp s-' + kind} style={{ ['--rot' as string]: ((i * 37) % 11) - 5 + 'deg' }} title={`${label}: ${n}`}>
      <b>{label}</b><small>×{n}</small>
    </span>
  );
  return (
    <section className="card fun-panel passport">
      <div className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span className="faint fun-kicker">Аниме-паспорт</span>
        <span className="faint" style={{ fontSize: 12 }}>{p.total} {plural(p.total, 'тайтл', 'тайтла', 'тайтлов')} просмотрено{p.pending ? ` · ещё ${p.pending} уточняются` : ''}</span>
      </div>
      {!p.total ? <p className="muted">Штампы появятся, когда в «Просмотрено» будут тайтлы.</p> : (
        <>
          <div className="stamps"><span className="stamps-h">Студии</span>{p.studios.length ? p.studios.slice(0, 16).map((s, i) => stamp('s' + s.name, s.name, s.count, 'studio', i)) : <span className="faint">уточняем…</span>}</div>
          <div className="stamps"><span className="stamps-h">Эпохи</span>{p.decades.map((d, i) => stamp('d' + d.decade, d.decade + '-е', d.count, 'decade', i + 3))}</div>
          <div className="stamps"><span className="stamps-h">Форматы</span>{p.formats.map((f, i) => stamp('f' + f.kind, KIND_LABEL[f.kind] ?? f.kind, f.count, 'format', i + 5))}</div>
        </>
      )}
    </section>
  );
}

function FavCharsCard({ base, own }: { base: string; own: boolean }) {
  const r = useLoad(() => api.get<{ items: FavCharItem[] }>(base + '/fav-chars'), [base]);
  const items = r.data?.items ?? [];
  if (!r.data) return null;
  return (
    <section className="card fun-panel">
      <span className="faint fun-kicker">Любимые персонажи</span>
      {!items.length ? <p className="muted" style={{ margin: 0 }}>{own ? 'Выбери любимого персонажа на странице тайтла — он появится здесь.' : 'Пока пусто.'}</p> : (
        <div className="fav-gallery">
          {items.map((c) => (
            <Link key={c.charId + c.anime.url} to={'/anime/' + c.anime.url} className="fav-g" title={c.anime.title}>
              <img src={c.image} alt="" loading="lazy" />
              <b className="ellipsis">{c.name}</b>
              <span className="faint ellipsis">{c.anime.title}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

export function SecretsCard({ base }: { base: string }) {
  const r = useLoad(() => api.get<SecretsPage>(base + '/secrets'), [base]);
  const s = r.data;
  if (!s) return null;
  return (
    <section className="card fun-panel secrets-panel">
      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}><span className="fun-kicker secret-kicker"><FI.spark size={14} /> Секретные достижения</span><b>{s.unlocked} / {s.total}</b></div>
      <div className="secrets">
        {[...s.items].sort((a, b) => Number(b.unlocked) - Number(a.unlocked)).map((x) => (
          <div key={x.id} className={'secret' + (x.unlocked ? ' on' : '')} title={x.unlocked ? x.text : 'Условие скрыто — попробуй догадаться'}>
            <BadgeArt glyph={SECRET_GLYPH[x.id]} tier={x.unlocked ? 5 : 0} secret size={56} label={x.unlocked ? x.title : 'Секрет не открыт'} />
            <span className="secret-txt"><b>{x.title}</b><span className="faint">{x.unlocked ? x.text : 'Условие скрыто'}</span></span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Открытые секретные достижения стоят первыми в витрине: того же размера, только со свечением. */
export function SecretShelf({ base, size = 40 }: { base: string; size?: number }) {
  const r = useLoad(() => api.get<SecretsPage>(base + '/secrets'), [base]);
  const got = r.data?.items.filter((x) => x.unlocked) ?? [];
  if (!got.length) return null;
  return (
    <span className="secret-shelf">
      {got.map((x) => <span key={x.id} className="secret-shelf-i" title={`${x.title} · секретное достижение`}><BadgeArt glyph={SECRET_GLYPH[x.id]} tier={5} secret size={size} label={x.title + ' (секретное)'} /></span>)}
    </span>
  );
}
