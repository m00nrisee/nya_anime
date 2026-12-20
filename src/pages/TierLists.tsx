import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Tier, TierItem, TierList, TierListCard, TierListData, TierKind } from '../../shared/communityPlus';
import { DEFAULT_TIERS, TIER_COLORS, TIER_LIMITS } from '../../shared/communityPlus';
import type { Entry } from '../../shared/types';
import { Avatar } from '../components/Avatar';
import { useConfirm } from '../components/ds';
import { PageHead } from '../components/layout';
import { ShareButton } from '../components/ShareCard';
import { ErrorBox, I, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ago, plural } from '../lib/format';
import './tierlists.css';

const fixPoster = (p: string | null) => (p?.startsWith('//') ? 'https:' + p : p);

/** Тир-листы сообщества и мои. */
export default function TierLists() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'all' | 'mine'>('all');
  const r = useLoad(() => api.get<{ items: TierListCard[]; nextCursor: number | null }>('/api/tierlists' + (tab === 'mine' ? '?mine=1' : '')), [tab, user?.id]);
  return (
    <main className="wrap col" style={{ gap: 18, maxWidth: 1000, paddingBottom: 64 }}>
      <PageHead title="Тир-листы" side={user ? <span className="row" style={{ gap: 8 }}><Link className="btn ghost sm" to="/tierlists/new?kind=characters"><I.users size={14} />Персонажи</Link><Link className="btn primary sm" to="/tierlists/new"><I.plus size={14} />Новый тир-лист</Link></span> : <Link className="btn ghost sm" to="/login?next=/tierlists/new">Войти, чтобы собрать свой</Link>} />
      {user ? (
        <div className="seg" role="tablist" aria-label="Чьи тир-листы" style={{ alignSelf: 'flex-start' }}>
          <button role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>Сообщество</button>
          <button role="tab" aria-selected={tab === 'mine'} onClick={() => setTab('mine')}>Мои</button>
        </div>
      ) : null}
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {!r.data && !r.error ? <Skeleton h={220} r={16} /> : null}
      {r.data && !r.data.items.length ? <div className="c2-empty"><I.layers size={26} /><b>{tab === 'mine' ? 'У тебя пока нет тир-листов' : 'Тир-листов пока нет'}</b><span>Разложи просмотренное по полкам от S до D и поделись с друзьями.</span></div> : null}
      <div className="tl-grid">
        {r.data?.items.map((t) => (
          <Link key={t.id} to={'/tierlists/' + t.id} className="tl-card">
            <span className="tl-covers" aria-hidden="true">{[0, 1, 2, 3].map((i) => (t.covers[i] ? <img key={i} src={t.covers[i]} alt="" loading="lazy" /> : <span key={i} />))}</span>
            <b className="ellipsis">{t.title}</b>
            <span className="faint" style={{ fontSize: 12 }}>{t.author ? t.author.displayName + ' · ' : ''}{t.count} {t.kind === 'characters' ? plural(t.count, 'персонаж', 'персонажа', 'персонажей') : plural(t.count, 'тайтл', 'тайтла', 'тайтлов')} · {ago(t.updatedAt)}</span>
          </Link>
        ))}
      </div>
    </main>
  );
}

/** Просмотр тир-листа. */
export function TierListView() {
  const { id = '' } = useParams();
  const r = useLoad(() => api.get<{ tierlist: TierList }>('/api/tierlists/' + id), [id]);
  const confirm = useConfirm();
  const toast = useToast();
  const nav = useNavigate();
  const t = r.data?.tierlist;
  const remove = async () => {
    if (!(await confirm({ title: 'Удалить тир-лист?', ok: 'Удалить', danger: true }))) return;
    try { await api.del('/api/tierlists/' + id); nav('/tierlists'); } catch (e: any) { toast({ text: e.message, kind: 'error' }); }
  };
  if (r.error) return <main className="wrap col" style={{ paddingTop: 24, gap: 12 }}><ErrorBox text={r.error} retry={r.reload} /><Link className="link" to="/tierlists">Все тир-листы</Link></main>;
  if (!t) return <main className="wrap col" style={{ paddingTop: 24 }}><Skeleton h={360} r={16} /></main>;
  return (
    <main className="wrap col" style={{ gap: 16, maxWidth: 1000, paddingTop: 20, paddingBottom: 64 }}>
      <Link className="link" to="/tierlists" style={{ alignSelf: 'flex-start' }}><I.left size={13} style={{ verticalAlign: '-2px' }} /> Все тир-листы</Link>
      <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="col grow" style={{ gap: 4, minWidth: 0, flexBasis: 260 }}>
          <h1 className="h2" style={{ margin: 0 }}>{t.title}</h1>
          {t.author ? <Link to={'/u/' + t.author.handle} className="row faint" style={{ gap: 8, fontSize: 13 }}><Avatar a={t.author} size={22} />{t.author.displayName} · {ago(t.updatedAt)}</Link> : null}
        </div>
        <ShareButton kind="tierlist" tierlist={t} />
        {t.mine ? <Link className="btn ghost sm" to={`/tierlists/${t.id}/edit`}><I.edit size={14} />Изменить</Link> : null}
        {t.mine ? <button className="btn ghost sm danger" onClick={remove}><I.trash size={14} /></button> : null}
      </div>
      <TierBoard data={t.data} />
    </main>
  );
}

function TierBoard({ data, edit }: { data: TierListData; edit?: { picked: number | null; onTier: (ti: number) => void; onItem: (it: TierItem) => void; onDrop: (ti: number, id: number) => void } }) {
  const [over, setOver] = useState<number | null>(null);
  return (
    <div className="tl-board">
      {data.tiers.map((tier, ti) => (
        <div key={ti} className={'tl-row' + (over === ti ? ' over' : '')}
          onDragOver={edit ? (e) => { e.preventDefault(); setOver(ti); } : undefined} onDragLeave={edit ? () => setOver(null) : undefined}
          onDrop={edit ? (e) => { e.preventDefault(); setOver(null); const id = Number(e.dataTransfer.getData('text/plain')); if (id) edit.onDrop(ti, id); } : undefined}
          onClick={edit && edit.picked ? () => edit.onTier(ti) : undefined}>
          <span className="tl-label" style={{ background: tier.color }}>{tier.label}</span>
          <div className="tl-items">
            {tier.items.map((it) => <TierChip key={it.id} it={it} edit={edit} />)}
            {!tier.items.length && edit ? <span className="tl-hint">{edit.picked ? 'Нажми, чтобы положить сюда' : (data.kind === 'characters' ? 'Перетащи сюда персонажа' : 'Перетащи сюда тайтл')}</span> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function TierChip({ it, edit }: { it: TierItem; edit?: { picked: number | null; onItem: (it: TierItem) => void } }) {
  if (!edit) return <Link to={'/anime/' + it.url} className="tl-item" title={it.title}><Poster src={it.poster} alt={it.title} /></Link>;
  return (
    <button type="button" className={'tl-item' + (edit.picked === it.id ? ' picked' : '')} title={it.title} draggable
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(it.id)); e.dataTransfer.effectAllowed = 'move'; }}
      onClick={(e) => { e.stopPropagation(); edit.onItem(it); }} aria-pressed={edit.picked === it.id} aria-label={it.title}>
      <Poster src={it.poster} alt="" />
    </button>
  );
}

/** Редактор: тайтлы из своего списка раскладываются по уровням перетаскиванием или нажатием (сначала тайтл, потом уровень). */
export function TierListEditor() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const [source, setSource] = useState<number>(0);
  const [chars, setChars] = useState<Map<number, TierItem>>(new Map());
  const [charList, setCharList] = useState<TierItem[] | null>(null);
  const [charErr, setCharErr] = useState('');
  const existing = useLoad(() => (id ? api.get<{ tierlist: TierList }>('/api/tierlists/' + id) : Promise.resolve(null)), [id]);
  const entries = useLoad(() => api.get<{ items: Entry[] }>('/api/entries'), []);
  const [title, setTitle] = useState<string | null>(null);
  const [tiers, setTiers] = useState<Tier[] | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const base = existing.data?.tierlist;
  const kind: TierKind = base ? base.data.kind ?? 'anime' : sp.get('kind') === 'characters' ? 'characters' : 'anime';
  const isChars = kind === 'characters';
  useEffect(() => {
    if (!isChars || !source) return;
    setCharList(null); setCharErr('');
    api.get<{ items: TierItem[] }>(`/api/anime/${source}/characters`).then((r) => {
      setCharList(r.items);
      setChars((m) => { const n = new Map(m); for (const c of r.items) n.set(c.id, c); return n; });
    }).catch((e) => setCharErr(e.message));
  }, [isChars, source]);
  const curTitle = title ?? base?.title ?? (isChars ? 'Мои персонажи' : 'Мой тир-лист');
  const curTiers = tiers ?? base?.data.tiers ?? DEFAULT_TIERS.map((t) => ({ ...t, items: [] }));
  const placed = useMemo(() => new Set(curTiers.flatMap((t) => t.items.map((x) => x.id))), [curTiers]);
  const seenTitles = useMemo(() => (entries.data?.items ?? []).filter((e) => e.status !== 'planned'), [entries.data]);
  const pool: TierItem[] = useMemo(() => isChars
    ? (charList ?? []).filter((c) => !placed.has(c.id) && (!q || c.title.toLowerCase().includes(q.toLowerCase())))
    : seenTitles
      .filter((e) => !placed.has(e.animeId) && (!q || e.title.toLowerCase().includes(q.toLowerCase())))
      .map((e) => ({ id: e.animeId, url: e.url, title: e.title, poster: fixPoster(e.poster) })), [isChars, charList, seenTitles, placed, q]);
  const all = useMemo(() => new Map<number, TierItem>([
    ...(isChars ? [...chars.entries()] : (entries.data?.items ?? []).map((e) => [e.animeId, { id: e.animeId, url: e.url, title: e.title, poster: fixPoster(e.poster) }] as const)),
    ...curTiers.flatMap((t) => t.items.map((x) => [x.id, x] as const)),
  ]), [isChars, chars, entries.data, curTiers]);

  const moveTo = (ti: number | null, itemId: number) => {
    const it = all.get(itemId);
    if (!it) return;
    const next = curTiers.map((t) => ({ ...t, items: t.items.filter((x) => x.id !== itemId) }));
    if (ti !== null) {
      if (placed.size >= TIER_LIMITS.items && !placed.has(itemId)) return toast({ text: `Не больше ${TIER_LIMITS.items} ${isChars ? 'персонажей' : 'тайтлов'}`, kind: 'error' });
      next[ti] = { ...next[ti], items: [...next[ti].items, it] };
    }
    setTiers(next);
    setPicked(null);
  };
  const setTier = (ti: number, patch: Partial<Tier>) => setTiers(curTiers.map((t, i) => (i === ti ? { ...t, ...patch } : t)));
  const save = async () => {
    setBusy(true);
    try {
      const payload = { title: curTitle, data: { tiers: curTiers, kind } };
      if (id) { await api.put('/api/tierlists/' + id, payload); nav('/tierlists/' + id); }
      else { const r = await api.post<{ id: number }>('/api/tierlists', payload); nav('/tierlists/' + r.id); }
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  if (existing.error) return <main className="wrap col" style={{ paddingTop: 24 }}><ErrorBox text={existing.error} retry={existing.reload} /></main>;
  if (id && !base) return <main className="wrap col" style={{ paddingTop: 24 }}><Skeleton h={360} r={16} /></main>;
  const edit = { picked, onTier: (ti: number) => picked && moveTo(ti, picked), onItem: (it: TierItem) => setPicked(picked === it.id ? null : it.id), onDrop: (ti: number, itemId: number) => moveTo(ti, itemId) };
  return (
    <main className="wrap col" style={{ gap: 16, maxWidth: 1100, paddingTop: 20, paddingBottom: 64 }}>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <input className="field grow" style={{ fontSize: 18, fontWeight: 700, minWidth: 220 }} value={curTitle} maxLength={TIER_LIMITS.title} onChange={(e) => setTitle(e.target.value)} aria-label="Название тир-листа" />
        <button className="btn ghost sm" onClick={() => nav(id ? '/tierlists/' + id : '/tierlists')}>Отмена</button>
        <button className="btn primary sm" aria-busy={busy} disabled={curTitle.trim().length < 2} onClick={save}>Опубликовать</button>
      </div>
      <TierBoard data={{ tiers: curTiers, kind }} edit={edit} />
      <details className="tl-setup">
        <summary>Настроить уровни</summary>
        <div className="col" style={{ gap: 8, marginTop: 10 }}>
          {curTiers.map((t, ti) => (
            <div key={ti} className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <input className="field" style={{ width: 120 }} value={t.label} maxLength={TIER_LIMITS.label} onChange={(e) => setTier(ti, { label: e.target.value })} aria-label={'Название уровня ' + (ti + 1)} />
              <div className="row" style={{ gap: 4 }}>{TIER_COLORS.map((c) => <button key={c} type="button" className={'tl-color' + (t.color === c ? ' on' : '')} style={{ background: c }} onClick={() => setTier(ti, { color: c })} aria-label={'Цвет ' + c} />)}</div>
              {curTiers.length > 1 ? <button type="button" className="btn ghost sm" onClick={() => setTiers(curTiers.filter((_, i) => i !== ti))} aria-label="Убрать уровень"><I.trash size={14} /></button> : null}
            </div>
          ))}
          {curTiers.length < TIER_LIMITS.tiers ? <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setTiers([...curTiers, { label: 'Новый', color: TIER_COLORS[curTiers.length % TIER_COLORS.length], items: [] }])}><I.plus size={14} />Уровень</button> : null}
        </div>
      </details>
      <section className="tl-pool" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const x = Number(e.dataTransfer.getData('text/plain')); if (x) moveTo(null, x); }}>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <b>{isChars ? 'Персонажи' : 'Твой список'}</b>
          {isChars ? (
            <select className="field" style={{ width: 240 }} value={source} onChange={(e) => setSource(Number(e.target.value))} aria-label="Из какого тайтла">
              <option value={0}>Выбери тайтл из списка…</option>
              {seenTitles.map((e) => <option key={e.animeId} value={e.animeId}>{e.title}</option>)}
            </select>
          ) : null}
          <span className="faint" style={{ fontSize: 13 }}>{picked ? 'Теперь нажми на уровень' : 'Перетащи постер на уровень или нажми на постер, а потом на уровень. Сюда — чтобы убрать.'}</span>
          <span className="grow" />
          {picked && placed.has(picked) ? <button className="btn ghost sm" onClick={() => moveTo(null, picked)}>Убрать с полки</button> : null}
          <input className="field" style={{ flex: '1 1 200px', maxWidth: 320 }} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={isChars ? 'Найти персонажа' : 'Найти в списке'} aria-label={isChars ? 'Найти персонажа' : 'Найти в своём списке'} />
        </div>
        {entries.error ? <ErrorBox text={entries.error} retry={entries.reload} /> : null}
        {!entries.data && !entries.error ? <Skeleton h={120} r={12} /> : null}
        {isChars ? (
          !source ? <span className="faint" style={{ fontSize: 14 }}>Выбери тайтл — появятся его персонажи. Можно собирать из разных тайтлов.</span>
          : charErr ? <span className="notice-err">{charErr}</span>
          : !charList ? <Skeleton h={120} r={12} />
          : !pool.length ? <span className="faint" style={{ fontSize: 14 }}>{q ? 'Ничего не нашлось' : charList.length ? 'Все персонажи этого тайтла уже разложены' : 'Для этого тайтла персонажей не нашлось'}</span> : null
        ) : null}
        {!isChars && entries.data && !pool.length ? <span className="faint" style={{ fontSize: 14 }}>{q ? 'Ничего не нашлось' : entries.data.items.length ? 'Все тайтлы уже разложены' : 'Список пуст — сначала отметь просмотренное в трекере'}</span> : null}
        <div className="tl-items pool">{pool.map((it) => <TierChip key={it.id} it={it} edit={edit} />)}</div>
      </section>
    </main>
  );
}
