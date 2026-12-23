// Советы друзей: «Посоветовать» на странице тайтла и блок «Друзья советуют» на главной.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { SocialMe } from '../../shared/social';
import type { Author } from '../../shared/community';
import { api } from '../lib/api';
import { ago } from '../lib/format';
import { Avatar } from './Avatar';
import { SecHead } from './layout';
import { I, Modal, Poster, Skeleton, useLoad, useToast } from './ui';

type Rec = { id: number; from: Author | null; anime: { id: number; url: string; title: string; poster: string | null }; note: string | null; at: number };

function RecDialog({ animeId, title, onClose }: { animeId: number; title: string; onClose: () => void }) {
  const me = useLoad(() => api.get<SocialMe>('/api/social/me'), []);
  const toast = useToast();
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const friends = me.data?.following.filter((f) => f.mutual) ?? [];
  const send = async () => {
    setBusy(true);
    try { await api.post('/api/recs', { handle: to, animeId, note: note.trim() }); toast({ text: 'Совет отправлен', kind: 'success' }); onClose(); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Modal label="Посоветовать другу" title="Посоветовать другу" onClose={onClose}>
      <p className="muted" style={{ margin: '0 0 12px' }}>«{title}» — друг получит уведомление и увидит совет на главной.</p>
      {!me.data ? <Skeleton h={120} r={12} /> : !me.data.profile?.enabled ? (
        <p className="muted">Советовать можно с открытым профилем. <Link className="link" to="/profile">Открыть профиль</Link></p>
      ) : !friends.length ? (
        <p className="muted">Пока нет друзей — советовать можно тем, кто подписан на тебя в ответ. <Link className="link" to="/people">Найти людей</Link></p>
      ) : (
        <form className="col" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (to) void send(); }}>
          <div className="rec-friends" role="radiogroup" aria-label="Кому">
            {friends.map((f) => (
              <button key={f.handle} type="button" role="radio" aria-checked={to === f.handle} className={'rec-friend' + (to === f.handle ? ' on' : '')} onClick={() => setTo(f.handle)}>
                <Avatar a={{ displayName: f.displayName, avatar: f.avatar ?? null }} size={32} />
                <span className="ellipsis">{f.displayName}</span>
              </button>
            ))}
          </div>
          <input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder="Пара слов, почему стоит посмотреть (необязательно)" aria-label="Комментарий к совету" />
          <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="btn ghost" onClick={onClose}>Отмена</button>
            <button className="btn primary" disabled={!to} aria-busy={busy}><I.send size={15} />Посоветовать</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function RecommendButton({ animeId, title }: { animeId: number; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn ghost sm" onClick={() => setOpen(true)} title="Посоветовать другу"><I.sparkle size={14} />Посоветовать</button>
      {open ? <RecDialog animeId={animeId} title={title} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** Блок главной: что советуют друзья. Пусто — не показываем. */
export function FriendRecs() {
  const r = useLoad(() => api.get<{ items: Rec[] }>('/api/recs'), []);
  const toast = useToast();
  const act = async (x: Rec, action: 'plan' | 'dismiss') => {
    r.setData((d) => d && { items: d.items.filter((y) => y.id !== x.id) });
    try { await api.post('/api/recs/' + x.id, { action }); if (action === 'plan') toast({ text: 'Добавлено в планы', kind: 'success' }); } catch (e: any) { toast({ text: e.message, kind: 'error' }); r.reload(); }
  };
  if (!r.data?.items.length) return null;
  return (
    <section className="sec">
      <SecHead icon={<I.sparkle size={16} />} tone="violet" title="Друзья советуют" />
      <div className="rec-row">
        {r.data.items.map((x) => (
          <article key={x.id} className="rec-card">
            <Link to={'/anime/' + x.anime.url} className="rec-poster"><Poster src={x.anime.poster} alt={x.anime.title} /></Link>
            <div className="col" style={{ gap: 6, minWidth: 0 }}>
              <Link to={'/anime/' + x.anime.url} className="rec-title clamp2">{x.anime.title}</Link>
              <span className="row faint" style={{ gap: 6, fontSize: 13 }}><Avatar a={x.from} size={20} /><span className="ellipsis">{x.from?.displayName ?? 'Друг'} · {ago(x.at)}</span></span>
              {x.note ? <p className="rec-note">«{x.note}»</p> : null}
              <div className="row" style={{ gap: 6, marginTop: 'auto' }}>
                <button className="btn primary sm" onClick={() => void act(x, 'plan')}><I.bookmark size={14} />В планы</button>
                <button className="btn ghost sm" aria-label="Не интересно" title="Не интересно" onClick={() => void act(x, 'dismiss')}><I.x size={14} /></button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
