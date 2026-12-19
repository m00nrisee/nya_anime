import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { I, useToast } from './ui';

/** Кнопка «Смотреть вместе» на странице тайтла: создаёт комнату и переходит в неё. */
export function WatchTogetherButton({ animeId, episode }: { animeId: number; episode: number }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!user) return nav('/login?next=' + encodeURIComponent(location.pathname));
    setBusy(true);
    try { const r = await api.post<{ code: string }>('/api/rooms', { animeId, episode }); nav('/rooms/' + r.code); } catch (e: any) { toast({ text: e.message, kind: 'error' }); } finally { setBusy(false); }
  };
  return <button className="btn ghost sm" aria-busy={busy} onClick={go} title="Создать комнату и позвать друзей"><I.users size={14} />Смотреть вместе</button>;
}
