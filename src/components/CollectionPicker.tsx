import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Collection, CollectionSummary } from '../../shared/platform';
import { COLLECTION_LIMIT } from '../../shared/platform';
import { api } from '../lib/api';
import { I, Modal, Skeleton, useLoad, useToast } from './ui';
import '../pages/platform.css';

/** Кнопка «В коллекцию» на странице тайтла: отметить, в каких коллекциях он лежит. */
export function CollectionPicker({ animeId, title }: { animeId: number; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn lg ghost" onClick={() => setOpen(true)}><I.list size={16} />В коллекцию</button>
      {open ? <PickerModal animeId={animeId} title={title} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function PickerModal({ animeId, title, onClose }: { animeId: number; title: string; onClose: () => void }) {
  const toast = useToast();
  const data = useLoad(async () => {
    const [list, has] = await Promise.all([
      api.get<{ items: CollectionSummary[] }>('/api/collections'),
      api.get<{ ids: number[] }>('/api/collections/by-anime/' + animeId),
    ]);
    return { items: list.items, has: new Set(has.ids) };
  }, [animeId]);
  const [busy, setBusy] = useState<number | 'new' | null>(null);
  const [name, setName] = useState('');
  const toggle = async (c: CollectionSummary) => {
    if (!data.data) return;
    const inside = data.data.has.has(c.id);
    setBusy(c.id);
    try {
      if (inside) await api.del(`/api/collections/${c.id}/items/${animeId}`);
      else await api.post(`/api/collections/${c.id}/items`, { animeId });
      data.setData((d) => { if (!d) return d; const has = new Set(d.has); if (inside) has.delete(c.id); else has.add(c.id); return { ...d, has }; });
      toast(inside ? `Убрано из «${c.name}»` : `Добавлено в «${c.name}»`);
    } catch (e) { toast(e instanceof Error ? e.message : 'Не получилось'); }
    finally { setBusy(null); }
  };
  const create = async () => {
    const n = name.trim();
    if (!n) return;
    setBusy('new');
    try {
      const r = await api.post<{ collection: Collection }>('/api/collections', { name: n });
      await api.post(`/api/collections/${r.collection.id}/items`, { animeId });
      setName('');
      data.reload();
      toast(`Создано и добавлено в «${n}»`);
    } catch (e) { toast(e instanceof Error ? e.message : 'Не получилось'); }
    finally { setBusy(null); }
  };
  const items = data.data?.items ?? [];
  return (
    <Modal label="Добавить в коллекцию" onClose={onClose}>
      <div className="col" style={{ gap: 14, minWidth: 380 }}>
        <div className="col" style={{ gap: 4 }}>
          <h2 className="h2">В коллекцию</h2>
          <span className="muted ellipsis">{title}</span>
        </div>
        {data.error ? <div className="err">{data.error}</div> : null}
        {data.loading && !data.data ? <Skeleton h={120} r={10} /> : null}
        {data.data && !items.length ? <span className="muted">Коллекций пока нет — создай первую ниже.</span> : null}
        <div className="col pl-pick-list">
          {items.map((c) => {
            const on = !!data.data?.has.has(c.id);
            return (
              <label key={c.id} className="row pl-pick">
                <input type="checkbox" checked={on} disabled={busy !== null} onChange={() => toggle(c)} />
                <span className="grow ellipsis">{c.name}</span>
                {on ? <I.check size={14} style={{ color: 'var(--green)' }} /> : null}
              </label>
            );
          })}
        </div>
        {items.length < COLLECTION_LIMIT ? (
          <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void create(); }}>
            <input className="field" maxLength={60} placeholder="Новая коллекция" aria-label="Название новой коллекции" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn ghost sm" disabled={!name.trim() || busy !== null}>{busy === 'new' ? '…' : 'Создать'}</button>
          </form>
        ) : null}
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Link className="link" to="/collections" onClick={onClose}>Все коллекции</Link>
          <button className="btn primary sm" onClick={onClose}>Готово</button>
        </div>
      </div>
    </Modal>
  );
}
