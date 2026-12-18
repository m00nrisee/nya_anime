import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DmPolicy } from '../../shared/community';
import { BIO_MAX, DM_POLICY_LABEL } from '../../shared/community';
import type { SocialMe, SocialSettings } from '../../shared/social';
import type { Entry } from '../../shared/types';
import { Avatar } from '../components/Avatar';
import { PageHead } from '../components/layout';
import { ErrorBox, Skeleton, Switch, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { SocialStatsPanel } from './Community';
import './social.css';

const EMPTY: SocialSettings = { handle: '', displayName: '', enabled: true, showStats: true, compareTaste: false, moderated: false, bio: '', avatar: null, showLists: true, dmPolicy: 'all' };

/** Настройки публичного профиля: всё, что видят другие, — в одном месте. */
export default function ProfileSettings() {
  const r = useLoad(() => api.get<SocialMe>('/api/social/me'), []);
  const entries = useLoad(() => api.get<{ items: Entry[] }>('/api/entries'), []);
  const [f, setF] = useState<SocialSettings>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(false);
  const toast = useToast();
  useEffect(() => { if (r.data) setF(r.data.profile ? { ...EMPTY, ...r.data.profile } : EMPTY); }, [r.data]);
  const isNew = r.data && !r.data.profile;
  const set = <K extends keyof SocialSettings>(k: K, v: SocialSettings[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true);
    try {
      const d = await api.put<SocialMe>('/api/social/me', { handle: f.handle, displayName: f.displayName, enabled: f.enabled, showStats: f.showStats, compareTaste: f.compareTaste, bio: f.bio ?? '', avatar: f.avatar ?? null, showLists: !!f.showLists, dmPolicy: f.dmPolicy ?? 'all' });
      r.setData(() => d);
      window.dispatchEvent(new Event('nya:counts'));
      toast(isNew ? 'Профиль создан' : 'Сохранено');
    } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  const unblock = async (key: string) => {
    try { await api.del('/api/social/blocks/' + encodeURIComponent(key)); r.reload(); } catch (e: any) { toast(e.message); }
  };
  const posters = [...new Map((entries.data?.items || []).filter((e) => e.poster).map((e) => [e.poster!, e])).values()].slice(0, 48);
  const locked = busy || f.moderated;
  return (
    <main className="wrap">
      <PageHead title={isNew ? 'Новый профиль' : 'Профиль'} side={r.data?.profile?.enabled && !r.data.profile.moderated ? <Link className="btn ghost sm" to={'/u/' + r.data.profile.handle}>Открыть мой профиль</Link> : null} />
      {r.error ? <ErrorBox text={r.error} retry={r.reload} /> : null}
      {r.loading && !r.data ? <Skeleton h={400} r={14} /> : null}
      {r.data ? (
        <div className="side-layout" style={{ gridTemplateColumns: 'minmax(0, 1fr) 340px' }}>
          <form className="card col" style={{ padding: 22, gap: 18 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
            {f.moderated ? <p className="err" style={{ margin: 0 }}>Профиль скрыт модератором.</p> : null}
            <div className="row" style={{ gap: 16, alignItems: 'center' }}>
              <Avatar a={{ displayName: f.displayName || f.handle || 'N', avatar: f.avatar ?? null }} size={72} />
              <div className="col" style={{ gap: 6 }}>
                <button type="button" className="btn ghost sm" disabled={locked} onClick={() => setPick(!pick)}>{pick ? 'Готово' : 'Выбрать аватар'}</button>
                {f.avatar ? <button type="button" className="link" style={{ fontSize: 13 }} onClick={() => set('avatar', null)}>Убрать</button> : null}
              </div>
            </div>
            {pick ? (
              <div className="ava-pick" role="listbox" aria-label="Аватар из постеров твоих тайтлов">
                {!posters.length ? <span className="muted" style={{ fontSize: 13 }}>Добавь тайтлы в трекер — их постеры можно взять аватаром</span> : null}
                {posters.map((e) => (
                  <button type="button" key={e.animeId} role="option" aria-selected={f.avatar === e.poster} title={e.title} onClick={() => set('avatar', e.poster)}>
                    <img src={e.poster!} alt={e.title} loading="lazy" />
                  </button>
                ))}
              </div>
            ) : null}
            <div className="social-fields">
              <label className="lbl">Псевдоним<input className="field" value={f.handle} disabled={locked} placeholder="moonrise" required minLength={3} maxLength={24} pattern="[a-zA-Z0-9][a-zA-Z0-9_\-]{2,23}" onChange={(e) => set('handle', e.target.value)} /></label>
              <label className="lbl">Имя на сайте<input className="field" value={f.displayName} disabled={locked} required maxLength={40} onChange={(e) => set('displayName', e.target.value)} /></label>
            </div>
            <label className="lbl">О себе<textarea className="field" rows={3} maxLength={BIO_MAX} disabled={locked} value={f.bio ?? ''} placeholder="Что любишь смотреть" onChange={(e) => set('bio', e.target.value)} /></label>
            <div className="col" style={{ gap: 4 }}>
              <Toggle on={f.enabled} disabled={locked} onClick={() => set('enabled', !f.enabled)} label="Профиль открыт" sub="Нужен, чтобы писать комментарии и сообщения" />
              <Toggle on={!!f.showLists} disabled={locked || !f.enabled} onClick={() => set('showLists', !f.showLists)} label="Показывать мои списки" sub="Смотрю, в планах, просмотрено. Оценки не показываются" />
              <Toggle on={f.showStats} disabled={locked || !f.enabled} onClick={() => set('showStats', !f.showStats)} label="Показывать статистику" sub="Счётчики, жанры, активность по дням, достижения; при открытых списках — любимые тайтлы (без оценок)" />
              <Toggle on={f.compareTaste} disabled={locked || !f.enabled} onClick={() => set('compareTaste', !f.compareTaste)} label="Сравнение вкусов" sub="Приблизительно, по разнице оценок" />
            </div>
            <label className="lbl">Кто может писать мне в личку
              <select className="field" disabled={locked} value={f.dmPolicy ?? 'all'} onChange={(e) => set('dmPolicy', e.target.value as DmPolicy)}>
                {(Object.keys(DM_POLICY_LABEL) as DmPolicy[]).map((k) => <option key={k} value={k}>{DM_POLICY_LABEL[k]}</option>)}
              </select>
            </label>
            <div className="row"><button className="btn primary" disabled={locked}>{busy ? 'Сохраняю…' : isNew ? 'Создать профиль' : 'Сохранить'}</button></div>
            <span className="faint" style={{ fontSize: 12 }}>Логин, Telegram и сами оценки не публикуются.</span>
          </form>
          <aside className="col" style={{ gap: 16 }}>
            <section className="card col" style={{ padding: 18, gap: 12 }}>
              <h2 className="h3">Статистика</h2>
              <SocialStatsPanel stats={r.data.stats} />
            </section>
            {r.data.blocked.length ? (
              <section className="card col" style={{ padding: 18, gap: 10 }}>
                <h2 className="h3">Заблокированные</h2>
                {r.data.blocked.map((p) => (
                  <div key={p.blockKey} className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{p.displayName} <span className="faint">@{p.handle}</span></span>
                    <button className="btn ghost xs" onClick={() => unblock(p.blockKey)}>Разблокировать</button>
                  </div>
                ))}
              </section>
            ) : null}
          </aside>
        </div>
      ) : null}
    </main>
  );
}

function Toggle({ on, onClick, label, sub, disabled }: { on: boolean; onClick: () => void; label: string; sub?: string; disabled?: boolean }) {
  return (
    <button type="button" className="toggle-row" aria-pressed={on} disabled={disabled} onClick={onClick}>
      <Switch on={on} />
      <span className="col" style={{ gap: 2 }}><span style={{ fontWeight: 600, fontSize: 14 }}>{label}</span>{sub ? <span className="faint" style={{ fontSize: 12 }}>{sub}</span> : null}</span>
    </button>
  );
}
