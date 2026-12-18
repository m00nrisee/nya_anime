import { SocialModeration } from '../components/SocialModeration';
import { Link } from 'react-router-dom';
import { useRef, useState } from 'react';
import type { User } from '../../shared/types';
import { I, Switch, useLoad, useToast } from '../components/ui';
import { api } from '../lib/api';
import { readStrictSpoilers,saveStrictSpoilers } from '../lib/spoilerSettings';
import { useAuth } from '../lib/auth';
import type { NotificationSettings, NotificationSettingsPatch } from '../../shared/platform';
import { HOURS } from '../lib/platform';
import './platform.css';

export default function Settings() {
  const { user, setUser } = useAuth();
  if (!user) return null;
  return (
    <main className="wrap col" style={{ gap: 24, maxWidth: 880 }}>
      <h1 className="h1">Настройки</h1>
      <Telegram user={user} setUser={setUser} />
      <Extension />
      <Profile user={user} setUser={setUser} />
      <SpoilerSettings />
      <Card title="Публичный профиль"><Link className="btn ghost" to="/community">Настройки сообщества</Link></Card>
      <Data />
      {user.role === 'admin' ? <><Admin /><SocialModeration /></> : null}
    </main>
  );
}

function Card({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="card col" style={{ padding: 28, gap: 16 }}>
      <div className="col" style={{ gap: 4 }}>
        <h2 className="h3" style={{ fontSize: 22 }}>{title}</h2>
        {sub ? <p className="muted" style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>{sub}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Telegram({ user, setUser }: { user: User; setUser: (u: User) => void }) {
  const toast = useToast();
  const [code, setCode] = useState<{ code: string; bot: string | null; configured: boolean } | null>(null);
  const put = async (p: Partial<{ notifyEpisodes: boolean; notifyReports: boolean }>) => {
    try { const r = await api.put<{ user: User }>('/api/me', p); setUser(r.user); } catch (e: any) { toast(e.message); }
  };
  const getCode = async () => {
    try { setCode(await api.post('/api/me/telegram/code')); } catch (e: any) { toast(e.message); }
  };
  const unlink = async () => {
    if (!confirm('Отвязать Telegram? Уведомления перестанут приходить.')) return;
    const r = await api.del<{ user: User }>('/api/me/telegram');
    setUser(r.user);
  };
  return (
    <Card title="Telegram" sub="Бот присылает новые серии того, что смотришь, и отчёт по анонсам по понедельникам. Кнопки в боте сразу меняют трекер на сайте.">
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
        <Toggle on={user.notifyEpisodes} label="Новые серии" sub="Для тайтлов в «Смотрю» и «В планах», кроме скрытых из календаря" onClick={() => put({ notifyEpisodes: !user.notifyEpisodes })} />
        <Toggle on={user.notifyReports} label="Отчёт по анонсам" sub="Понедельник, 9:00 по Ташкенту" onClick={() => put({ notifyReports: !user.notifyReports })} />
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
          <label className="row" style={{ gap: 8 }}>
            <span className="muted">в</span>
            <select className="field" style={{ width: 110, minHeight: 40, padding: '0 12px' }} value={d.dailyHour} disabled={busy} onChange={(e) => put({ dailyHour: Number(e.target.value) })} aria-label="Час сводки по Ташкенту">
              {HOURS.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
            </select>
            <span className="muted">по Ташкенту</span>
          </label>
        ) : null}
      </div>
      <span className="muted" style={{ fontSize: 14 }}>
        Проверка выходит раз в 30 минут. Уже отмеченные серии не присылаются.
        {d.mutedTitles ? ` Уведомления выключены для ${d.mutedTitles} тайтл. (колокольчик на странице тайтла).` : ''}
        {d.mode === 'daily' && d.pending ? ` В очереди на сводку: ${d.pending}.` : ''}
        {!d.telegramLinked ? ' Сначала привяжи Telegram.' : ''}
      </span>
    </div>
  );
}

function Extension() {
  const toast = useToast();
  const st = useLoad(() => api.get<{ active: boolean }>('/api/me/ext-token'), []);
  const [token, setToken] = useState<string | null>(null);
  const create = async () => {
    if (st.data?.active && !confirm('Создать новый токен? Старый перестанет работать в расширении.')) return;
    try { setToken((await api.post<{ token: string }>('/api/me/ext-token')).token); st.setData({ active: true }); } catch (e: any) { toast(e.message); }
  };
  const revoke = async () => {
    if (!confirm('Отключить расширение? Панель на Yummy перестанет работать.')) return;
    try { await api.del('/api/me/ext-token'); setToken(null); st.setData({ active: false }); toast('Токен отключён'); } catch (e: any) { toast(e.message); }
  };
  const copy = (t: string, msg: string) => navigator.clipboard.writeText(t).then(() => toast(msg), () => toast('Не скопировалось: выдели и скопируй вручную'));
  const code = { background: '#0000004d', padding: '2px 8px', borderRadius: 8, fontWeight: 700 } as const;
  return (
    <Card title="Расширение для браузера" sub="Панель трекера прямо на странице тайтла Yummy Anime: отметить серию и сменить статус, не уходя от плеера.">
      <ol style={{ margin: 0, paddingLeft: 22, lineHeight: 1.8, color: 'var(--text-2)' }}>
        <li><a className="link" href="/nya-extension.zip" download>Скачай архив</a> и распакуй его.</li>
        <li>Открой <code style={code}>chrome://extensions</code>, включи «Режим разработчика» справа сверху.</li>
        <li>Нажми «Загрузить распакованное» и выбери папку <code style={code}>nya-extension</code>.</li>
        <li>В открывшемся окне вставь адрес сайта и токен.</li>
      </ol>
      {token ? (
        <div className="col" style={{ gap: 10 }}>
          <div className="row" style={{ gap: 10 }}>
            <input className="field grow" readOnly value={token} onFocus={(e) => e.currentTarget.select()} aria-label="Токен расширения" style={{ fontFamily: 'ui-monospace, monospace', fontSize: 14 }} />
            <button className="btn primary sm" style={{ boxShadow: 'none' }} onClick={() => copy(token, 'Токен скопирован')}>Скопировать</button>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>Токен показывается один раз. Адрес сайта: <button className="link" onClick={() => copy(location.origin, 'Адрес скопирован')}>{location.origin}</button></p>
        </div>
      ) : null}
      <div className="row" style={{ gap: 10 }}>
        {st.data?.active ? <span className="chip green">Подключено</span> : null}
        <button className={st.data?.active ? 'btn ghost sm' : 'btn primary sm'} style={{ boxShadow: 'none' }} onClick={create}>{st.data?.active ? 'Новый токен' : 'Создать токен'}</button>
        {st.data?.active ? <button className="btn ghost sm" onClick={revoke}>Отключить</button> : null}
      </div>
    </Card>
  );
}

function Toggle({ on, label, sub, onClick }: { on: boolean; label: string; sub: string; onClick: () => void }) {
  return (
    <button className="row" aria-pressed={on} onClick={onClick} style={{ gap: 14, border: 0, background: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
      <Switch on={on} />
      <span className="col"><span style={{ fontWeight: 600 }}>{label}</span><span className="muted" style={{ fontSize: 14 }}>{sub}</span></span>
    </button>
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
    <Card title="Профиль" sub={`Логин: ${user.login}`}>
      <div className="row" style={{ gap: 10, alignItems: 'flex-end' }}>
        <label className="lbl grow">Как тебя называть<input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
        <button className="btn ghost" disabled={name === user.name} onClick={saveName}>Сохранить</button>
      </div>
      <form className="row" style={{ gap: 10, alignItems: 'flex-end' }} onSubmit={savePass}>
        <input type="text" autoComplete="username" value={user.login} readOnly hidden />
        <label className="lbl grow">Старый пароль<input className="field" type="password" autoComplete="current-password" value={oldP} onChange={(e) => setOldP(e.target.value)} required /></label>
        <label className="lbl grow">Новый пароль<input className="field" type="password" autoComplete="new-password" value={newP} onChange={(e) => setNewP(e.target.value)} minLength={8} maxLength={1024} required /></label>
        <button className="btn ghost" type="submit">Сменить пароль</button>
      </form>
    </Card>
  );
}

function SpoilerSettings(){
  const [strict,setStrict]=useState(()=>readStrictSpoilers());
  const toast=useToast();
  return <Card title="Защита от спойлеров" sub="Настройка этого браузера. Строгий режим скрывает описание тайтла, сюжетные комментарии, названия незаконченных арок и порядок просмотра до явного открытия."><button className="switch-btn" aria-pressed={strict} onClick={()=>{const next=!strict;if(saveStrictSpoilers(next))setStrict(next);else toast('Браузер не позволил сохранить настройку');}}><Switch on={strict}/>Строгий режим</button></Card>;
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
    <Card title="Мои данные" sub="Трекер, история серий, топы, коллекции, скрытое и решения по анонсам одним файлом. Можно перенести в другой аккаунт.">
      <div className="row" style={{ gap: 10 }}>
        <a className="btn ghost sm" href="/api/me/export" download>Скачать JSON</a>
        <Link className="btn ghost sm" to="/import">Импорт из других трекеров</Link>
        <button className="btn ghost sm" disabled={importing} onClick={() => file.current?.click()}>Загрузить из файла</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => {const f=e.target.files?.[0];e.target.value="";if(f)void imp(f);}} />
      </div>
      {preview?<div className="col" style={{gap:10,padding:14,borderRadius:12,background:'#ffffff08'}}><strong>Предпросмотр: {preview.name}</strong><span className="muted">Трекер: {preview.counts[0]} · топы: {preview.counts[1]} · история серий: {preview.counts[2]}</span><span className="muted">Совпадающие тайтлы будут заменены данными файла. Перед восстановлением скачай текущую копию. История с одинаковой отметкой времени повторно не добавляется.</span><div className="row" style={{gap:8}}><button className="btn primary sm" disabled={importing} onClick={restore}>{importing?'Восстанавливаю…':'Восстановить'}</button><button className="btn ghost sm" disabled={importing} onClick={()=>setPreview(null)}>Отмена</button></div></div>:null}
    </Card>
  );
}

function Admin() {
  const toast = useToast();
  const users = useLoad(() => api.get<{ items: { id: number; login: string; name: string; role: string; created_at: number; tg: number }[] }>('/api/admin/users'), []);
  const hook = async () => {
    try { const r = await api.post<{ ok: boolean; hook: string }>('/api/admin/telegram/webhook'); toast(r.ok ? 'Бот подключён: ' + r.hook : 'Telegram не принял вебхук'); } catch (e: any) { toast(e.message); }
  };
  const seed = async () => {
    if (!confirm('Загрузить архив (просмотренное из Топ-100 и два архивных топа) ещё раз? Существующие записи не пропадут.')) return;
    try { const r = await api.post<{ entries: number }>('/api/admin/seed'); toast('Архив загружен: ' + r.entries); } catch (e: any) { toast(e.message); }
  };
  return (
    <Card title="Админ" sub="Видно только владельцу.">
      <div className="row" style={{ gap: 10 }}>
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
