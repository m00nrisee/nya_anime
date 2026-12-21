import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { CommentReason, CommunityReport } from '../../shared/community';
import { COMMENT_REASON_LABEL, discussionHref } from '../../shared/community';
import { api } from '../lib/api';
import { ago } from '../lib/format';
import { useToast } from './ui';

/** Жалобы на комментарии и личные сообщения. Модератор видит только текст, на который пожаловались. */
export function CommunityModeration() {
  const [items, setItems] = useState<CommunityReport[] | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const load = async () => {
    setBusy(true);
    try { setItems((await api.get<{ items: CommunityReport[] }>('/api/admin/community-reports')).items); } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  const act = async (r: CommunityReport, action: 'hide' | 'dismiss' | 'restore') => {
    setBusy(true);
    try { await api.post(`/api/admin/community-reports/${r.type}/${r.id}`, { action }); await load(); } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  const open = items?.filter((x) => x.state === 'open').length ?? 0;
  return (
    <section className="card col" style={{ padding: 22, gap: 14 }}>
      <div className="row"><h2 className="h3 grow">Жалобы в обсуждениях{items ? ` · открытых ${open}` : ''}</h2><button className="btn ghost sm" disabled={busy} onClick={load}>{items ? 'Обновить' : 'Загрузить'}</button></div>
      {items?.length === 0 ? <p className="muted" style={{ margin: 0 }}>Жалоб нет</p> : null}
      {items?.map((r) => (
        <div key={r.type + r.id} className="col" style={{ gap: 6, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <span className="faint" style={{ fontSize: 12 }}>
            {r.type === 'comment' ? 'Комментарий' : 'Личное сообщение'} · {r.author ? '@' + r.author.handle : 'профиль закрыт'} · {r.type === 'comment' ? COMMENT_REASON_LABEL[r.reason as CommentReason] ?? r.reason : 'жалоба получателя'} · жалоб {r.reports} · {ago(r.createdAt)}
            {r.anime ? <> · <Link className="link" style={{ fontSize: 12 }} to={discussionHref(r.anime)}>{r.anime.title}</Link></> : null}
          </span>
          <p style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 14 }}>{r.body || <i className="faint">текст удалён</i>}</p>
          <span className="faint" style={{ fontSize: 12 }}>Жалоба: {r.state === 'open' ? 'открыта' : r.state === 'dismissed' ? 'отклонена' : 'принята'} · {r.targetState === 'hidden' ? 'скрыто' : r.targetState === 'deleted' ? 'удалено' : 'видно всем'}</span>
          <div className="row" style={{ gap: 8 }}>
            {r.targetState !== 'hidden' && r.targetState !== 'deleted' ? <button className="btn ghost xs" disabled={busy} onClick={() => act(r, 'hide')}>{r.type === 'comment' ? 'Скрыть' : 'Удалить сообщение'}</button> : null}
            {r.type === 'comment' && r.targetState === 'hidden' ? <button className="btn ghost xs" disabled={busy} onClick={() => act(r, 'restore')}>Вернуть</button> : null}
            {r.state === 'open' ? <button className="btn ghost xs" disabled={busy} onClick={() => act(r, 'dismiss')}>Отклонить жалобу</button> : null}
          </div>
        </div>
      ))}
    </section>
  );
}
