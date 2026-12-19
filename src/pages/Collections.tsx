import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Collection, CollectionSummary } from '../../shared/platform';
import { COLLECTION_ITEM_LIMIT, COLLECTION_LIMIT } from '../../shared/platform';
import { PageHead, PICKS_TABS, TabLinks } from '../components/layout';
import { api } from '../lib/api';
import { moveId } from '../lib/platform';
import { ErrorBox, I, Modal, Poster, Skeleton, useLoad, useToast } from '../components/ui';
import './platform.css';
import { Toggle, useConfirm } from '../components/ds';
import { Avatar } from '../components/Avatar';
import { PCard } from '../components/layout';

const message = (e: unknown) => (e instanceof Error ? e.message : 'Что-то пошло не так');

/** Форма названия и заметки: создание и переименование. */
function CollectionForm({ initial, title, submit, onClose }: { initial?: { name: string; note: string }; title: string; submit: (v: { name: string; note: string }) => Promise<void>; onClose: () => void }) {
  const [v, setV] = useState(initial ?? { name: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal label={title} onClose={onClose}>
      <form className="col" style={{ gap: 14 }} onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setError(null);
        try { await submit({ name: v.name.trim(), note: v.note.trim() }); } catch (err) { setError(message(err)); setBusy(false); }
      }}>
        <h2 className="h2">{title}</h2>
        <label className="col" style={{ gap: 6 }}>Название
          <input className="field" autoFocus required maxLength={60} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Например: пересмотреть зимой" />
        </label>
        <label className="col" style={{ gap: 6 }}>Заметка <span className="muted" style={{ fontSize: 14 }}>необязательно</span>
          <textarea className="field" rows={3} maxLength={500} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
        </label>
        {error ? <div className="err" role="alert">{error}</div> : null}
        <div className="row" style={{ gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" className="btn ghost sm" onClick={onClose}>Отмена</button>
          <button className="btn primary sm" disabled={busy || !v.name.trim()}>{busy ? 'Сохраняю…' : 'Сохранить'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Collections() {
  const list = useLoad(() => api.get<{ items: CollectionSummary[] }>('/api/collections'), []);
  const [creating, setCreating] = useState(false);
  const nav = useNavigate();
  const items = list.data?.items ?? [];
  return (
    <main className="wrap col pl-page">
      <PageHead title="Подборки" count={list.data ? items.length : null} side={<><TabLinks label="Подборки" tabs={PICKS_TABS} /><button className="btn primary sm" disabled={items.length >= COLLECTION_LIMIT} onClick={() => setCreating(true)}><I.plus size={14} />Новая</button></>} />
      {list.error ? <ErrorBox text={list.error} retry={list.reload} /> : null}
      {list.loading && !list.data ? <Skeleton h={220} r={22} /> : null}
      {list.data && !items.length ? (
        <div className="empty dashed">Коллекций пока нет</div>
      ) : null}
      <div className="pl-collections">
        {items.map((c) => (
          <Link key={c.id} to={'/collections/' + c.id} className="card lift col pl-collection">
            <div className="pl-covers" aria-hidden="true">
              {Array.from({ length: 4 }, (_, i) => c.posters[i] ? <img key={i} src={c.posters[i]} alt="" loading="lazy" /> : <span key={i} />)}
            </div>
            <strong style={{ overflowWrap: 'anywhere' }}>{c.name}</strong>
            <span className="muted" style={{ fontSize: 14 }}>{c.count ? `${c.count} ${c.count % 10 === 1 && c.count % 100 !== 11 ? 'тайтл' : 'тайтлов'}` : 'Пусто'}</span>
          </Link>
        ))}
      </div>
      {items.length >= COLLECTION_LIMIT ? <p className="muted pl-note">Достигнут предел: {COLLECTION_LIMIT} коллекций.</p> : null}
      {creating ? <CollectionForm title="Новая коллекция" onClose={() => setCreating(false)} submit={async (v) => {
        const r = await api.post<{ collection: Collection }>('/api/collections', v);
        nav('/collections/' + r.collection.id);
      }} /> : null}
    </main>
  );
}

export function CollectionPage() {
  const { id } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const nav = useNavigate();
  const c = useLoad(() => api.get<{ collection: Collection }>('/api/collections/' + encodeURIComponent(id!)), [id]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const col = c.data?.collection;
  const apply = async (fn: () => Promise<{ collection: Collection }>, ok?: string) => {
    setBusy(true);
    try { const r = await fn(); c.setData(() => r); if (ok) toast(ok); } catch (e) { toast(message(e)); c.reload(); } finally { setBusy(false); }
  };
  if (c.error) return <main className="wrap col pl-page"><Link className="link" to="/collections">← Коллекции</Link><ErrorBox text={c.status === 404 ? 'Коллекция не найдена' : c.error} retry={c.status === 404 ? undefined : c.reload} /></main>;
  if (!col) return <main className="wrap col pl-page"><Skeleton h={300} r={22} /></main>;
  const ids = col.items.map((x) => x.animeId);
  return (
    <main className="wrap col pl-page">
      <Link className="link" to="/collections">← Коллекции</Link>
      <div className="row pl-head">
        <div className="col" style={{ gap: 6, minWidth: 0 }}>
          <h1 className="h1" style={{ fontSize: 26, overflowWrap: 'anywhere' }}>{col.name}</h1>
          {col.note ? <p className="muted" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{col.note}</p> : null}
          <span className="muted" style={{ fontSize: 13 }}>{col.count} из {COLLECTION_ITEM_LIMIT}</span>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Toggle compact on={!!col.isPublic} disabled={busy} label="В профиле" onChange={(v) => apply(() => api.put('/api/collections/' + col.id, { isPublic: v }), v ? 'Коллекция видна в профиле' : 'Коллекция снова личная')} />
          {col.isPublic ? <button className="btn ghost sm" onClick={() => navigator.clipboard.writeText(location.origin + '/c/' + col.id).then(() => toast({ text: 'Ссылка на коллекцию скопирована', kind: 'success' }))}><I.copy size={14} />Ссылка</button> : null}
          <button className="btn ghost sm" onClick={() => setEditing(true)}><I.edit size={15} />Изменить</button>
          <button className="btn ghost sm" disabled={busy} onClick={async () => {
            if (!(await confirm({ title: `Удалить коллекцию «${col.name}»?`, text: 'Тайтлы останутся в трекере и каталоге.', ok: 'Удалить', danger: true }))) return;
            try { await api.del('/api/collections/' + col.id); toast('Коллекция удалена'); nav('/collections'); } catch (e) { toast(message(e)); }
          }}><I.trash size={15} />Удалить</button>
        </div>
      </div>
      {!col.items.length ? <div className="empty dashed">Пусто</div> : null}
      <ol className="col pl-items" aria-label="Тайтлы коллекции">
        {col.items.map((it, i) => (
          <li key={it.animeId} className="card row pl-item">
            <span className="pl-num">{i + 1}</span>
            <Poster src={it.poster} alt="" style={{ width: 46, height: 64, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
            <Link className="grow pl-title" to={'/anime/' + it.url}>{it.title}</Link>
            <div className="row" style={{ gap: 4 }}>
              <button className="icon-btn" aria-label={`Поднять «${it.title}»`} disabled={busy || i === 0} onClick={() => apply(() => api.put('/api/collections/' + col.id + '/order', { animeIds: moveId(ids, it.animeId, -1) }))}><I.chevron style={{ transform: 'rotate(180deg)' }} /></button>
              <button className="icon-btn" aria-label={`Опустить «${it.title}»`} disabled={busy || i === col.items.length - 1} onClick={() => apply(() => api.put('/api/collections/' + col.id + '/order', { animeIds: moveId(ids, it.animeId, 1) }))}><I.chevron /></button>
              <button className="icon-btn" aria-label={`Убрать «${it.title}» из коллекции`} disabled={busy} onClick={() => apply(() => api.del('/api/collections/' + col.id + '/items/' + it.animeId), 'Убрано из коллекции')}><I.x /></button>
            </div>
          </li>
        ))}
      </ol>
      {editing ? <CollectionForm title="Изменить коллекцию" initial={{ name: col.name, note: col.note }} onClose={() => setEditing(false)} submit={async (v) => {
        const r = await api.put<{ collection: Collection }>('/api/collections/' + col.id, v);
        c.setData(() => r); setEditing(false); toast('Сохранено');
      }} /> : null}
    </main>
  );
}

/** Открытая коллекция другого пользователя: только просмотр. */
export function PublicCollection() {
  const { id } = useParams();
  const c = useLoad(() => api.get<{ collection: Collection }>('/api/collections/' + encodeURIComponent(id!) + '/view'), [id]);
  const col = c.data?.collection;
  if (c.error) return <main className="wrap col pl-page"><ErrorBox text={c.error} /></main>;
  if (!col) return <main className="wrap col pl-page"><Skeleton h={300} r={22} /></main>;
  return (
    <main className="wrap col pl-page" style={{ maxWidth: 900 }}>
      {col.owner ? <Link className="row" to={'/u/' + col.owner.handle} style={{ gap: 10, alignSelf: 'flex-start' }}><Avatar a={col.owner} size={32} /><span className="muted" style={{ fontSize: 14 }}>Коллекция <b style={{ color: 'var(--text)' }}>{col.owner.displayName}</b></span></Link> : null}
      <div className="col" style={{ gap: 6 }}>
        <h1 className="h1" style={{ fontSize: 28, overflowWrap: 'anywhere' }}>{col.name}</h1>
        {col.note ? <p className="muted" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{col.note}</p> : null}
        <span className="faint" style={{ fontSize: 13 }}>{col.count} {col.count % 10 === 1 && col.count % 100 !== 11 ? 'тайтл' : 'тайтлов'}</span>
      </div>
      {!col.items.length ? <div className="empty dashed">Пусто</div> : null}
      <div className="grid5">
        {col.items.map((it, i) => <PCard key={it.animeId} to={'/anime/' + it.url} poster={it.poster} title={it.title} badgeL={<span className="chip">{i + 1}</span>} />)}
      </div>
    </main>
  );
}
