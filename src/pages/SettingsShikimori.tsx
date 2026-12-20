// Привязка Shikimori: вход через окно разрешения Shikimori, перенос списка и автосинхронизация.
import { useEffect, useRef, useState } from 'react';
import { I, useLoad, useToast } from '../components/ui';
import { Toggle, useConfirm } from '../components/ds';
import { api } from '../lib/api';
import { ago, plural } from '../lib/format';
import { SetCard } from './SettingsCard';

type ShikiStatus = { configured: boolean; link: null | { nickname: string; auto: boolean; push?: boolean; pushPending?: number; lastSyncAt: number | null; imported: number; pending: number; error: string | null } };

const BACK: Record<string, [string, 'success' | 'error']> = {
  linked: ['Shikimori привязан — переношу список', 'success'],
  denied: ['Доступ на Shikimori не разрешён', 'error'],
  expired: ['Ссылка устарела — попробуй привязать ещё раз', 'error'],
  taken: ['Этот аккаунт Shikimori уже привязан к другому профилю Nya', 'error'],
  error: ['Shikimori не ответил — попробуй ещё раз', 'error'],
};

export function ShikimoriSettings() {
  const toast = useToast();
  const confirm = useConfirm();
  const s = useLoad(() => api.get<ShikiStatus>('/api/shikimori'), []);
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);
  const l = s.data?.link;

  /** Шаги синхронизации, пока очередь не опустеет (не больше 40 за раз). */
  const run = async (full = false) => {
    if (busy) return;
    setBusy(true); stop.current = false;
    try {
      let r = await api.post<ShikiStatus>('/api/shikimori/sync', { full });
      s.setData(r);
      for (let i = 0; i < 40 && r.link?.pending && !stop.current; i++) { r = await api.post<ShikiStatus>('/api/shikimori/sync', {}); s.setData(r); }
      if (r.link && !r.link.pending) toast({ text: 'Список с Shikimori перенесён', kind: 'success' });
    } catch (e: any) { toast({ text: e.message, kind: 'error' }); s.reload(); }
    finally { setBusy(false); }
  };

  // Возврат со страницы Shikimori: показать итог и сразу начать перенос
  useEffect(() => {
    const q = new URLSearchParams(location.search), r = q.get('shiki');
    if (!r || !BACK[r]) return;
    toast({ text: BACK[r][0], kind: BACK[r][1] });
    q.delete('shiki');
    history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '') + location.hash);
    if (r === 'linked') void run();
    return () => { stop.current = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unlink = async () => {
    if (!(await confirm({ title: 'Отвязать Shikimori?', text: 'Перенесённые тайтлы останутся в трекере, новые изменения подтягиваться не будут.', ok: 'Отвязать', danger: true }))) return;
    stop.current = true;
    try { s.setData(await api.del<ShikiStatus>('/api/shikimori')); toast('Shikimori отвязан'); } catch (e: any) { toast(e.message); }
  };
  const setAuto = async (auto: boolean) => { try { s.setData(await api.put<ShikiStatus>('/api/shikimori', { auto })); } catch (e: any) { toast(e.message); } };
  const setPush = async (push: boolean) => { try { s.setData(await api.put<ShikiStatus>('/api/shikimori', { push })); } catch (e: any) { toast(e.message); } };

  return (
    <SetCard title="Shikimori" sub="Привяжи аккаунт — просмотренное там само появится в трекере" icon={<I.refresh size={17} />}>
      {s.data && !s.data.configured ? <div className="notice-err"><I.lock size={15} />Привязка ещё не настроена на сервере.</div> : null}
      {s.data?.configured && !l ? (
        <div className="shk-row">
          <span className="shk-logo" aria-hidden="true">S</span>
          <span className="col grow" style={{ gap: 2 }}>
            <b>Аккаунт не привязан</b>
            <span className="muted" style={{ fontSize: 13 }}>Откроется окно Shikimori — там нажми «Разрешить». Мы просим только доступ к списку аниме, без почты и пароля.</span>
          </span>
          <a className="btn primary sm" href="/api/shikimori/connect"><I.link size={14} />Привязать</a>
        </div>
      ) : null}
      {l ? (
        <>
          <div className="shk-row">
            <span className="shk-logo on" aria-hidden="true">S</span>
            <span className="col grow" style={{ gap: 2, minWidth: 0 }}>
              <b>@{l.nickname}</b>
              <span className="muted" style={{ fontSize: 13 }}>
                {busy || l.pending ? `Переношу… осталось ${l.pending} ${plural(l.pending, 'запись', 'записи', 'записей')}` : l.lastSyncAt ? `Синхронизировано ${ago(l.lastSyncAt)}` : 'Ещё не синхронизировалось'}
                {l.imported ? ` · перенесено ${l.imported}` : ''}
              </span>
            </span>
            <button className="btn ghost sm" aria-busy={busy} disabled={busy} onClick={() => void run()}><I.refresh size={14} />Синхронизировать</button>
          </div>
          {l.error ? <div className="notice-err"><I.alert size={15} />{l.error}{/привяжи/.test(l.error) ? <> · <a className="link" href="/api/shikimori/connect">Привязать заново</a></> : null}</div> : null}
          <Toggle on={l.auto} label="Автоматически" sub="Раз в несколько часов подтягиваем новые изменения. Если на Nya ты менял(а) тайтл позже — твоя запись важнее." onChange={setAuto} />
          <Toggle on={!!l.push} label="Отправлять мои изменения в Shikimori" sub={`Статус, серии и оценка из трекера уйдут в твой список Shikimori. Удаления не отправляются.${l.pushPending ? ` Ждут отправки: ${l.pushPending}.` : ''}`} onChange={setPush} />
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn ghost sm" disabled={busy} onClick={() => void run(true)}>Перенести весь список заново</button>
            <button className="btn ghost sm danger" onClick={unlink}>Отвязать</button>
          </div>
        </>
      ) : null}
    </SetCard>
  );
}
