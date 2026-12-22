import { useState } from 'react';
import { I, useLoad, useToast } from '../components/ui';
import { useConfirm } from '../components/ds';
import { api } from '../lib/api';
import { ago } from '../lib/format';
import { addPasskey, passkeysSupported } from '../lib/passkey';
import { SetCard } from './SettingsCard';
import { t } from '../lib/i18n';

type Session = { id: string; agent: string; createdAt: number | null; lastSeenAt: number | null; current: boolean };
type LoginEv = { method: string; agent: string; at: number };
type Passkey = { id: string; name: string; createdAt: number; lastUsedAt: number | null };

const METHOD: Record<string, string> = { password: t('Пароль'), register: t('Регистрация'), passkey: t('Ключ доступа'), reset: t('Сброс пароля'), tv: t('Код на телевизоре') };

/** Имя ключа по умолчанию — по устройству, на котором его создают. */
function deviceName() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  return 'Это устройство';
}

/** Сеансы на устройствах, журнал входов и ключи доступа. */
export function SecuritySettings() {
  const toast = useToast();
  const confirm = useConfirm();
  const s = useLoad(() => api.get<{ items: Session[]; logins: LoginEv[] }>('/api/me/sessions'), []);
  const k = useLoad(() => api.get<{ items: Passkey[] }>('/api/me/passkeys'), []);
  const [name, setName] = useState(deviceName);
  const [busy, setBusy] = useState(false);
  const [showLog, setShowLog] = useState(false);

  const add = async () => {
    setBusy(true);
    try { await addPasskey(name.trim() || deviceName()); toast({ text: 'Ключ добавлен — теперь можно входить без пароля', kind: 'success' }); k.reload(); } catch (e: any) { toast(e.message); } finally { setBusy(false); }
  };
  const drop = async (p: Passkey) => {
    if (!(await confirm({ title: `Удалить ключ «${p.name}»?`, text: 'Войти с ним больше не получится. Сам ключ останется в менеджере паролей устройства — его можно удалить там.', ok: 'Удалить', danger: true }))) return;
    try { await api.del('/api/me/passkeys/' + p.id); k.reload(); } catch (e: any) { toast(e.message); }
  };
  const rename = async (p: Passkey) => {
    const n = window.prompt(t('Название ключа'), p.name);
    if (!n || n.trim() === p.name) return;
    try { await api.put('/api/me/passkeys/' + p.id, { name: n.trim() }); k.reload(); } catch (e: any) { toast(e.message); }
  };
  const close = async (x: Session) => {
    try { await api.del('/api/me/sessions/' + x.id); s.reload(); toast('Сеанс завершён'); } catch (e: any) { toast(e.message); }
  };
  const closeAll = async () => {
    if (!(await confirm({ title: 'Выйти на всех других устройствах?', text: 'Останется только этот сеанс. На остальных устройствах нужно будет войти заново.', ok: 'Выйти везде', danger: true }))) return;
    try { const r = await api.del<{ closed: number }>('/api/me/sessions'); s.reload(); toast(`Завершено сеансов: ${r.closed}`); } catch (e: any) { toast(e.message); }
  };

  const others = s.data?.items.filter((x) => !x.current).length ?? 0;
  return (
    <SetCard title="Безопасность" sub="Где выполнен вход, история входов и вход без пароля" icon={<I.lock size={18} />}>
      <span className="sec-sub">{t('Ключи доступа')}</span>
      <span className="muted" style={{ fontSize: 14 }}>Вход по отпечатку, Face ID или PIN устройства — без пароля. Ключ хранится на устройстве или в менеджере паролей, сайт видит только открытую часть.</span>
      {k.data?.items.length ? (
        <div className="sec-list">
          {k.data.items.map((p) => (
            <div key={p.id} className="sec-row">
              <span className="sec-ico"><I.lock size={16} /></span>
              <div className="sec-main"><b>{p.name}</b><span>Добавлен {ago(p.createdAt)}{p.lastUsedAt ? ` · вход ${ago(p.lastUsedAt)}` : ' · ещё не использовался'}</span></div>
              <button className="btn icon ghost sm" aria-label={`Переименовать ключ ${p.name}`} data-tip="Переименовать" onClick={() => rename(p)}><I.edit size={15} /></button>
              <button className="btn icon ghost sm" aria-label={`Удалить ключ ${p.name}`} data-tip="Удалить" onClick={() => drop(p)}><I.trash size={15} /></button>
            </div>
          ))}
        </div>
      ) : null}
      {passkeysSupported() ? (
        <div className="row" style={{ gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <label className="lbl grow" style={{ minWidth: 180 }}>{t('Название ключа')}<input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
          <button className="btn primary sm" style={{ boxShadow: 'none' }} disabled={busy} onClick={add}><I.plus size={15} />{busy ? t('Ждём устройство…') : t('Добавить ключ доступа')}</button>
        </div>
      ) : <span className="faint" style={{ fontSize: 14 }}>Этот браузер не поддерживает ключи доступа.</span>}

      <span className="sec-sub">{t('Где выполнен вход')}</span>
      {s.error ? <div className="err" style={{ fontSize: 14 }}>{s.error}</div> : null}
      <div className="sec-list">
        {s.data?.items.map((x) => (
          <div key={x.id} className={'sec-row' + (x.current ? ' current' : '')}>
            <span className="sec-ico"><I.globe size={16} /></span>
            <div className="sec-main">
              <b>{x.agent}</b>
              <span>{x.current ? t('Это устройство') : x.lastSeenAt ? `Был активен ${ago(x.lastSeenAt)}` : t('Давно не заходил')}{x.createdAt ? ` · вход ${ago(x.createdAt)}` : ''}</span>
            </div>
            {x.current ? <span className="chip green">{t('Сейчас')}</span> : <button className="btn ghost sm" onClick={() => close(x)}>{t('Завершить')}</button>}
          </div>
        ))}
      </div>
      {others > 0 ? <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={closeAll}><I.logout size={15} />{t('Выйти на всех других устройствах')}</button> : null}

      {s.data?.logins.length ? (
        <>
          <button className="link-btn" style={{ alignSelf: 'flex-start', fontSize: 14 }} aria-expanded={showLog} onClick={() => setShowLog(!showLog)}>{showLog ? 'Скрыть историю входов' : `История входов (${s.data.logins.length})`}</button>
          {showLog ? (
            <div className="sec-log">
              {s.data.logins.map((l, i) => (
                <div key={i} style={{ display: 'contents' }}>
                  <span className="chip">{t(METHOD[l.method] ?? l.method)}</span>
                  <span>{l.agent}</span>
                  <span className="faint">{ago(l.at)}</span>
                </div>
              ))}
            </div>
          ) : null}
          <span className="faint" style={{ fontSize: 13 }}>Видишь незнакомое устройство — смени пароль: остальные сеансы завершатся сами.</span>
        </>
      ) : null}
    </SetCard>
  );
}
