import { SocialModeration } from '../components/SocialModeration';
import { CommunityModeration } from '../components/CommunityModeration';
import { ModTools } from '../components/ModTools';
import { UsagePanel } from '../components/UsagePanel';
import { Link } from 'react-router-dom';
import { useRef, useState } from 'react';
import type { User } from '../../shared/types';
import { I, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { readStrictSpoilers,saveStrictSpoilers } from '../lib/spoilerSettings';
import { useAuth } from '../lib/auth';
import type { NotificationSettings, NotificationSettingsPatch } from '../../shared/platform';
import { HOURS } from '../lib/platform';
import './platform.css';
import { PageHead, SectionNav } from '../components/layout';
import { Select, Toggle as DsToggle, useConfirm } from '../components/ds';
import { TimezoneSelect } from '../components/TimezoneSelect';
import { NotifySettings } from './SettingsNotify';
import { t } from '../lib/i18n';
import { BuilderSettings, HomeBlocksSettings } from './SettingsBuilder';
import { AppearanceSettings, FilterSettings, HiddenSettings, LanguageSettings } from './SettingsLook';
import { SecuritySettings } from './SettingsSecurity';
import { ShikimoriSettings } from './SettingsShikimori';
import { ImportHub, YummyActivityCard } from './ImportList';
import { DeleteAccount } from './SettingsDelete';
import { CalendarFeed, TrackerSettings } from './SettingsTracker';

export default function Settings() {
  const { user, setUser } = useAuth();
  if (!user) return null;
  return (
    <main className="wrap" style={{ paddingBottom: 64 }}>
      <PageHead title="Настройки" />
      <div className="rail-layout">
      <aside className="rail-side"><SectionNav variant="rail" title="Разделы" items={[
        { id: 's-look', label: t('Оформление'), icon: <I.palette size={15} /> },
        { id: 's-builder', label: t('Конструктор'), icon: <I.layers size={15} /> },
        { id: 's-home', label: t('Главная'), icon: <I.grid size={15} /> },
        { id: 's-filters', label: t('Фильтры'), icon: <I.eyeOff size={15} /> },
        { id: 's-lang', label: t('Язык'), icon: <I.globe size={15} /> },
        { id: 's-tracker', label: t('Трекер'), icon: <I.check size={15} /> },
        { id: 's-notify', label: t('Уведомления'), icon: <I.bell size={15} /> },
        { id: 's-tg', label: t('Telegram'), icon: <I.send size={15} /> },
        { id: 's-account', label: t('Аккаунт'), icon: <I.user size={15} /> },
        { id: 's-security', label: t('Безопасность'), icon: <I.shield size={15} /> },
        { id: 's-public', label: t('Публичный профиль'), icon: <I.eye size={15} /> },
        { id: 's-spoilers', label: t('Спойлеры'), icon: <I.lock size={15} /> },
        { id: 's-data', label: t('Импорт данных'), icon: <I.upload size={15} /> },
        { id: 's-delete', label: t('Удаление'), icon: <I.trash size={15} /> },
        ...(user.role === 'admin' ? [{ id: 's-admin', label: t('Модерация'), icon: <I.flag size={15} /> }] : []),
      ]} /></aside>
      <div className="col" style={{ gap: 18, minWidth: 0 }}>
      <div id="s-look" className="anchor"><AppearanceSettings /></div>
      <div id="s-builder" className="anchor"><BuilderSettings /></div>
      <div id="s-home" className="anchor"><HomeBlocksSettings /></div>
      <div id="s-filters" className="anchor col" style={{ gap: 18 }}><FilterSettings /><HiddenSettings /></div>
      <div id="s-lang" className="anchor"><LanguageSettings /></div>
      <div id="s-tracker" className="anchor col" style={{ gap: 18 }}><TrackerSettings /><CalendarFeed /></div>
      <div id="s-notify" className="anchor"><NotifySettings /></div>
      <div id="s-tg" className="anchor"><Telegram user={user} setUser={setUser} /></div>
      <div id="s-account" className="anchor"><Profile user={user} setUser={setUser} /></div>
      <div id="s-security" className="anchor"><SecuritySettings /></div>
      <div id="s-public" className="anchor"><Card title="Публичный профиль" sub="Аватарка, описание, открытые списки и кто может писать тебе" icon={<I.eye size={18} />}><Link className="btn ghost" style={{ alignSelf: 'flex-start' }} to="/profile">Настроить профиль</Link></Card></div>
      <div id="s-spoilers" className="anchor"><SpoilerSettings /></div>
      <div id="s-data" className="anchor col" style={{ gap: 18 }}>
        <Card title="Импорт данных" sub="Yummy Anime, Shikimori, MyAnimeList и AniList — по нику, без пароля; или из файла экспорта" icon={<I.upload size={17} />}><ImportHub /></Card>
        <YummyActivityCard />
        <ShikimoriSettings />
        <Data />
      </div>
      <div id="s-delete" className="anchor"><DeleteAccount /></div>
      {user.role === 'admin' ? <div id="s-admin" className="anchor col" style={{ gap: 18 }}><UsagePanel /><Admin /><CommunityModeration /><SocialModeration /><ModTools /></div> : null}
      </div>
      </div>
    </main>
  );
}

function Card({ title, sub, icon, children }: { title: string; sub?: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="set-card">
      <div className="set-head">
        {icon ? <span className="set-ico" aria-hidden="true">{icon}</span> : null}
        <div className="col grow" style={{ gap: 2 }}>
          <h2 className="h3" style={{ fontSize: 17 }}>{t(title)}</h2>
          {sub ? <span className="faint" style={{ fontSize: 13 }}>{t(sub)}</span> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

function Telegram({ user, setUser }: { user: User; setUser: (u: User) => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [code, setCode] = useState<{ code: string; bot: string | null; configured: boolean } | null>(null);
  const put = async (p: Partial<{ notifyEpisodes: boolean; notifyReports: boolean }>) => {
    try { const r = await api.put<{ user: User }>('/api/me', p); setUser(r.user); } catch (e: any) { toast(e.message); }
  };
  const getCode = async () => {
    try { setCode(await api.post('/api/me/telegram/code')); } catch (e: any) { toast(e.message); }
  };
  const unlink = async () => {
    if (!(await confirm({ title: 'Отвязать Telegram?', text: 'Уведомления о сериях и сводки перестанут приходить. Привязать снова можно в любой момент.', ok: 'Отвязать', danger: true }))) return;
    const r = await api.del<{ user: User }>('/api/me/telegram');
    setUser(r.user);
  };
  return (
    <Card title="Telegram" sub="Новые серии и анонсы недели в боте" icon={<I.send size={17} />}>
      {user.telegram.linked ? (
        <div className="row" style={{ gap: 12 }}>
          <span className="chip green">Привязан{user.telegram.username ? ' · @' + user.telegram.username : ''}</span>
          <button className="btn ghost sm" onClick={async () => { try { const x = await api.post<{ sent: number }>('/api/reports/send'); toast(`Отчёт отправлен в Telegram (${x.sent})`); } catch (e: any) { toast(e.message); } }}>Прислать отчёт сейчас</button>
          <button className="btn ghost sm" onClick={unlink}>Отвязать</button>
        </div>
      ) : code ? (
        <div className="col" style={{ gap: 12 }}>
          {!code.configured ? <div className="err" style={{ fontSize: 15 }}>Бот ещё не настроен владельцем сайта: нет токена. Код сработает, когда бот появится.</div> : null}
          <ol style={{ margin: 0, paddingLeft: 22, lineHeight: 1.8, color: 'var(--text-2)' }}>
            <li>Открой бота {code.bot ? <a className="link" href={`https://t.me/${code.bot}?start=${code.code}`} target="_blank" rel="noreferrer">@{code.bot}</a> : 'в Telegram'}</li>
            <li>Нажми «Запустить» или отправь: <code style={{ background: '#0000004d', padding: '2px 8px', borderRadius: 8, fontWeight: 700 }}>/start {code.code}</code></li>
            <li>Обнови эту страницу. Код действует 15 минут.</li>
          </ol>
          {code.bot ? <a className="btn primary sm" style={{ alignSelf: 'flex-start', boxShadow: 'none' }} href={`https://t.me/${code.bot}?start=${code.code}`} target="_blank" rel="noreferrer"><I.send size={14} />Открыть бота</a> : null}
        </div>
      ) : (
        <button className="btn primary sm" style={{ alignSelf: 'flex-start', boxShadow: 'none' }} onClick={getCode}>Привязать Telegram</button>
      )}
      <div className="col" style={{ gap: 10, paddingTop: 4 }}>
        <Toggle on={user.notifyEpisodes} label="Новые серии" sub="Смотрю и В планах" onClick={() => put({ notifyEpisodes: !user.notifyEpisodes })} />
        <Toggle on={user.notifyReports} label="Отчёт по анонсам" sub="По понедельникам утром" onClick={() => put({ notifyReports: !user.notifyReports })} />
      </div>
      {user.notifyEpisodes ? <NotifySchedule key={String(user.notifyEpisodes)} /> : null}
    </Card>
  );
}

/** Как присылать новые серии: сразу или одной сводкой в выбранный час. */
function NotifySchedule() {
  const toast = useToast();
  const st = useLoad(() => api.get<NotificationSettings>('/api/me/notifications'), []);
  const [busy, setBusy] = useState(false);
  const put = async (p: NotificationSettingsPatch) => {
    setBusy(true);
    try { const r = await api.put<NotificationSettings>('/api/me/notifications', p); st.setData(() => r); toast('Сохранено'); } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  const d = st.data;
  if (st.error) return <div className="err" style={{ fontSize: 14 }}>Не удалось загрузить режим уведомлений: {st.error}</div>;
  if (!d) return null;
  return (
    <div className="col pl-notify">
      <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 600 }}>Новые серии приходят</span>
        <div className="seg" role="radiogroup" aria-label="Режим уведомлений о сериях">
          <button role="radio" aria-checked={d.mode === 'instant'} disabled={busy} onClick={() => d.mode !== 'instant' && put({ mode: 'instant' })}>Сразу</button>
          <button role="radio" aria-checked={d.mode === 'daily'} disabled={busy} onClick={() => d.mode !== 'daily' && put({ mode: 'daily' })}>Сводкой раз в день</button>
        </div>
        {d.mode === 'daily' ? (
          <div className="row" style={{ gap: 8 }}>
            <span className="muted">в</span>
            <Select<number> label="Час сводки" size="sm" value={d.dailyHour} disabled={busy} onChange={(v) => put({ dailyHour: v })} options={HOURS.map((h) => ({ value: h.value, label: h.label }))} />
            <span className="muted">по твоему времени</span>
          </div>
        ) : null}
      </div>
      <span className="muted" style={{ fontSize: 14 }}>
        
        {d.mutedTitles ? ` Уведомления выключены для ${d.mutedTitles} тайтл. (колокольчик на странице тайтла).` : ''}
        {d.mode === 'daily' && d.pending ? ` В очереди на сводку: ${d.pending}.` : ''}
        {!d.telegramLinked ? ' Сначала привяжи Telegram.' : ''}
      </span>
    </div>
  );
}

function Toggle({ on, label, sub, onClick }: { on: boolean; label: string; sub: string; onClick: () => void }) {
  return <DsToggle on={on} label={label} sub={sub} onChange={onClick} />;
}

/** Почта аккаунта: нужна для сброса пароля. Меняется только после подтверждения нового адреса. */
function EmailBlock({ user }: { user: User }) {
  const toast = useToast();
  const cfg = useLoad(() => api.get<{ email: boolean }>('/api/auth/config'), []);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState('');
  if (!cfg.data?.email && !user.email) return null;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { const r = await api.put<{ email: string }>('/api/me/email', { email, password: pass }); setSentTo(r.email); setOpen(false); setPass(''); }
    catch (er: any) { toast({ text: er.message, kind: 'error' }); } finally { setBusy(false); }
  };
  return (
    <div className="set-block">
      <span className="set-label">Почта</span>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {user.email ? <><b>{user.email}</b>{user.emailVerified ? <span className="pill-ok"><I.check size={12} />подтверждена</span> : <span className="pill-warn">не подтверждена</span>}</> : <span className="muted">Не указана — без неё пароль можно сбросить только через Telegram</span>}
        {cfg.data?.email && !open ? <button className="btn ghost sm" onClick={() => setOpen(true)}>{user.email ? 'Сменить' : 'Добавить почту'}</button> : null}
      </div>
      {sentTo ? <span className="faint" style={{ fontSize: 13 }}>Письмо отправлено на {sentTo}. Адрес сменится, когда ты откроешь ссылку из него.</span> : null}
      {open ? (
        <form className="row set-pass" style={{ gap: 10, alignItems: 'flex-end' }} onSubmit={save}>
          <label className="lbl grow">Новая почта<input className="field" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} autoFocus /></label>
          <label className="lbl grow">Текущий пароль<input className="field" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} required /></label>
          <button className="btn primary" aria-busy={busy} disabled={busy} type="submit">Прислать ссылку</button>
          <button className="btn ghost" type="button" onClick={() => setOpen(false)}>Отмена</button>
        </form>
      ) : null}
    </div>
  );
}

function Profile({ user, setUser }: { user: User; setUser: (u: User) => void }) {
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [oldP, setOldP] = useState('');
  const [newP, setNewP] = useState('');
  const saveName = async () => {
    try { const r = await api.put<{ user: User }>('/api/me', { name }); setUser(r.user); toast('Имя сохранено'); } catch (e: any) { toast(e.message); }
  };
  const savePass = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.put('/api/me', { oldPassword: oldP, password: newP }); setOldP(''); setNewP(''); toast('Пароль изменён. На других устройствах нужно будет войти заново.'); } catch (e: any) { toast(e.message); }
  };
  return (
    <Card title="Аккаунт" sub={`Логин: ${user.login}`} icon={<I.user size={18} />}>
      <div className="row" style={{ gap: 10, alignItems: 'flex-end' }}>
        <label className="lbl grow">Как тебя называть<input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
        <button className="btn ghost" disabled={name === user.name} onClick={saveName}>Сохранить</button>
      </div>
      <div className="set-block"><span className="set-label">Часовой пояс</span><TimezoneSelect /></div>
      <form className="row set-pass" style={{ gap: 10, alignItems: 'flex-end' }} onSubmit={savePass}>
        <input type="text" autoComplete="username" value={user.login} readOnly hidden />
        <label className="lbl grow">Старый пароль<input className="field" type="password" autoComplete="current-password" value={oldP} onChange={(e) => setOldP(e.target.value)} required /></label>
        <label className="lbl grow">Новый пароль<input className="field" type="password" autoComplete="new-password" value={newP} onChange={(e) => setNewP(e.target.value)} minLength={8} maxLength={1024} required /></label>
        <button className="btn ghost" type="submit">Сменить пароль</button>
      </form>
      <EmailBlock user={user} />
    </Card>
  );
}

function SpoilerSettings(){
  const [strict,setStrict]=useState(()=>readStrictSpoilers());
  const toast=useToast();
  return <Card title="Защита от спойлеров" icon={<I.eyeOff size={18} />}><DsToggle on={strict} label="Строгий режим" sub="Скрывает описание, названия будущих арок и порядок просмотра" onChange={()=>{const next=!strict;if(saveStrictSpoilers(next))setStrict(next);else toast({ text: 'Браузер не позволил сохранить настройку', kind: 'error' });}} /></Card>;
}

function Data() {
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [preview,setPreview]=useState<{name:string;data:Record<string,unknown>;counts:number[]}|null>(null);
  const [importing,setImporting]=useState(false);
  const imp = async (f: File) => {
    setPreview(null);
    try {
      if(f.size>8*1024*1024)throw new Error('Файл больше 8 МБ');
      const d=JSON.parse(await f.text());
      if(!d||d.format!=='nya-anime-export'||!['entries','tops','dismissed','decisions','watchLog'].every(k=>d[k]===undefined||Array.isArray(d[k])))throw new Error('Это не резервная копия Nya Anime');
      setPreview({name:f.name,data:d,counts:['entries','tops','watchLog'].map(k=>d[k]?.length??0)});
    }catch(e:any){toast(e.message||'Файл не читается');}
  };
  const restore=async()=>{
    if(!preview||importing)return;
    setImporting(true);
    try { const r=await api.post<{imported:number}>('/api/me/import',preview.data);toast(`Загружено записей: ${r.imported}`);setPreview(null); }
    catch(e:any){toast(e.message||'Не удалось загрузить файл');}
    finally{setImporting(false);}
  };
  return (
    <Card title="Мои данные" sub="Всё одним файлом: трекер, история, топы, коллекции" icon={<I.upload size={17} />}>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <a className="btn ghost sm" href="/api/me/export" download>Скачать JSON</a>
        <Link className="btn ghost sm" to="/import?tab=data">Выгрузка в MAL/CSV и очистка</Link>
        <button className="btn ghost sm" disabled={importing} onClick={() => file.current?.click()}>Загрузить из файла</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => {const f=e.target.files?.[0];e.target.value="";if(f)void imp(f);}} />
      </div>
      {preview?<div className="col" style={{gap:10,padding:14,borderRadius:12,background:'#ffffff08'}}><strong>Предпросмотр: {preview.name}</strong><span className="muted">Трекер: {preview.counts[0]} · топы: {preview.counts[1]} · история серий: {preview.counts[2]}</span><span className="muted">Совпадающие тайтлы будут заменены данными файла. Перед восстановлением скачай текущую копию. История с одинаковой отметкой времени повторно не добавляется.</span><div className="row" style={{gap:8}}><button className="btn primary sm" disabled={importing} onClick={restore}>{importing?'Восстанавливаю…':'Восстановить'}</button><button className="btn ghost sm" disabled={importing} onClick={()=>setPreview(null)}>Отмена</button></div></div>:null}
    </Card>
  );
}

function Admin() {
  const toast = useToast();
  const confirm = useConfirm();
  const users = useLoad(() => api.get<{ items: { id: number; login: string; name: string; role: string; created_at: number; tg: number }[] }>('/api/admin/users'), []);
  const hook = async () => {
    try { const r = await api.post<{ ok: boolean; hook: string }>('/api/admin/telegram/webhook'); toast(r.ok ? 'Бот подключён: ' + r.hook : 'Telegram не принял вебхук'); } catch (e: any) { toast(e.message); }
  };
  const seed = async () => {
    if (!(await confirm({ title: 'Загрузить архив ещё раз?', text: 'Просмотренное из Топ-100 и два архивных топа. Существующие записи не пропадут.', ok: 'Загрузить' }))) return;
    try { const r = await api.post<{ entries: number }>('/api/admin/seed'); toast('Архив загружен: ' + r.entries); } catch (e: any) { toast(e.message); }
  };
  return (
    <Card title="Админ" icon={<I.gear size={18} />}>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <button className="btn ghost sm" onClick={hook}><I.send size={14} />Подключить бота к сайту</button>
        <button className="btn ghost sm" onClick={seed}>Загрузить архив заново</button>
      </div>
      <div className="col" style={{ gap: 6 }}>
        <span style={{ fontWeight: 700, fontSize: 15 }}>Пользователи: {users.data?.items.length ?? '…'}</span>
        {users.data?.items.map((u) => (
          <div key={u.id} className="row" style={{ gap: 12, fontSize: 14, padding: '8px 12px', borderRadius: 12, background: '#ffffff08' }}>
            <span style={{ fontWeight: 600, width: 160 }} className="ellipsis">{u.login}</span>
            <span className="muted grow ellipsis">{u.name}</span>
            {u.role === 'admin' ? <span className="chip accent" style={{ height: 24, fontSize: 12 }}>админ</span> : null}
            {u.tg ? <span className="chip" style={{ height: 24, fontSize: 12 }}>Telegram</span> : null}
            <span className="faint">{new Date(u.created_at * 1000).toLocaleDateString('ru-RU')}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}
