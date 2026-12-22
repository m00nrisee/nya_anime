import { useState } from 'react';
import { setWelcome } from '../lib/welcome';
import { safeNext } from '../lib/safeNext';
import { ApiError } from '../lib/api';
import { useLoad } from '../components/ui';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { User } from '../../shared/types';
import { Ambient } from '../components/ui';
import { api } from '../lib/api';
import { browserZone } from '../lib/zone';
import { useAuth } from '../lib/auth';
import { loginWithPasskey, passkeysSupported } from '../lib/passkey';
import { I } from '../components/ui';
import { t } from '../lib/i18n';
import { HumanCheck } from '../components/HumanCheck';

export default function Login({ mode }: { mode: 'login' | 'register' }) {
  const { setUser } = useAuth();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [login, setLogin] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [reset, setReset] = useState<null | 'ask' | 'code'>(null);
  const [code, setCode] = useState('');
  const [info, setInfo] = useState('');
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const cfg = useLoad(() => api.get<{ email: boolean; turnstile?: string | null }>('/api/auth/config'), []);
  const needEmail = !!cfg.data?.email;
  // Проверка на бота: регистрация и сброс пароля (там уходят письма и сообщения)
  const siteKey = cfg.data?.turnstile || '';
  const [human, setHuman] = useState('');
  const [humanTry, setHumanTry] = useState(0);
  const needHuman = !!siteKey && !human;
  const reg = mode === 'register';
  const next = safeNext(sp.get('next'));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const r = await api.post<{ user?: User; pending?: boolean; email?: string }>(reg ? '/api/auth/register' : '/api/auth/login', reg ? { login, name, password, tz: browserZone(), human, ...(needEmail ? { email } : {}) } : { login, password });
      if (reg) setWelcome('pending');
      if (r.pending) { setPending(r.email ?? email); return; }
      setUser(r.user!);
      nav(next, { replace: true });
    } catch (e: any) {
      setErr(e.message);
      setUnverified(!reg && e instanceof ApiError && e.status === 403);
      if (reg && siteKey) setHumanTry((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const done = (u: User) => { setUser(u); nav(next, { replace: true }); };
  const viaKey = async () => {
    setErr('');
    setBusy(true);
    try { done((await loginWithPasskey()).user); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const resetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      if (reset === 'ask') {
        const r = await api.post<{ message: string }>('/api/auth/reset/start', { login, human });
        setInfo(r.message);
        setReset('code');
      } else done((await api.post<{ user: User }>('/api/auth/reset/finish', { login, code, password })).user);
    } catch (e: any) { setErr(e.message); if (reset === 'ask' && siteKey) setHumanTry((n) => n + 1); } finally { setBusy(false); }
  };

  const resend = async () => {
    setBusy(true);
    try { setInfo((await api.post<{ message: string }>('/api/auth/email/resend', { login })).message); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  if (pending) return (
    <div className="page">
      <Ambient />
      <main className="wrap" style={{ display: 'flex', justifyContent: 'center', paddingTop: 72 }}>
        <div className="card col login-card" style={{ alignItems: 'center', textAlign: 'center' }}>
          <span className="mail-ico" aria-hidden="true"><I.send size={26} /></span>
          <h1 className="h2" style={{ fontSize: 24 }}>{t('Проверь почту')}</h1>
          <p className="muted" style={{ margin: 0, fontSize: 15, lineHeight: 1.55 }}>{t('Мы отправили ссылку на')} <b style={{ color: 'var(--hi)' }}>{pending}</b>. {t('Открой письмо и нажми «Подтвердить почту» — после этого ты сразу войдёшь.')}</p>
          <p className="faint" style={{ margin: 0, fontSize: 13 }}>{t('Письма нет пару минут — загляни в «Спам» или запроси ещё раз.')}</p>
          {info ? <div className="ok-note" role="status">{info}</div> : null}
          {err ? <div className="err" role="alert">{err}</div> : null}
          <button className="btn ghost" disabled={busy} onClick={resend}>{t('Отправить письмо ещё раз')}</button>
          <Link className="link" to="/login">{t('Ко входу')}</Link>
        </div>
      </main>
    </div>
  );

  if (!reg && reset) return (
    <div className="page">
      <Ambient />
      <main className="wrap" style={{ display: 'flex', justifyContent: 'center', paddingTop: 72 }}>
        <form onSubmit={resetSubmit} className="card col login-card">
          <h1 className="h2" style={{ fontSize: 24 }}>{t('Новый пароль')}</h1>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            {reset === 'ask' ? t('Пришлём ссылку на почту аккаунта и код в Telegram, если он привязан.') : <>{info} {t('Пришла ссылка в письме — просто открой её. Код из Telegram введи ниже.')}</>}
          </p>
          <label className="lbl">
            {t('Логин или почта')}
            <input className="field" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} required minLength={3} maxLength={254} autoFocus={reset === 'ask'} readOnly={reset === 'code'} />
          </label>
          {reset === 'code' ? (
            <>
              <label className="lbl">
                {t('Код из Telegram')}
                <input className="field code-field" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required minLength={6} maxLength={6} autoFocus placeholder="000000" />
              </label>
              <label className="lbl">
                {t('Новый пароль')}
                <input className="field" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} maxLength={1024} />
                <span className="faint" style={{ fontSize: 13, fontWeight: 400 }}>{t('Не короче 8 символов. Все остальные сеансы завершатся.')}</span>
              </label>
            </>
          ) : null}
          {reset === 'ask' && siteKey ? <HumanCheck siteKey={siteKey} onToken={setHuman} nonce={humanTry} /> : null}
          {err ? <div className="err" role="alert" style={{ fontSize: 15 }}>{err}</div> : null}
          <button className="btn primary" disabled={busy || (reset === 'ask' && needHuman)} type="submit">{busy ? t('Секунду…') : reset === 'ask' ? t('Прислать ссылку') : t('Сохранить и войти')}</button>
          <div className="row" style={{ justifyContent: 'space-between', fontSize: 14 }}>
            <button type="button" className="link-btn" onClick={() => { setReset(null); setErr(''); setCode(''); }}>{t('← Ко входу')}</button>
            {reset === 'code' ? <button type="button" className="link-btn" disabled={busy} onClick={() => { setReset('ask'); setCode(''); setErr(''); }}>{t('Прислать заново')}</button> : null}
          </div>
        </form>
      </main>
    </div>
  );

  return (
    <div className="page">
      <Ambient />
      <main className="wrap" style={{ display: 'flex', justifyContent: 'center', paddingTop: 72 }}>
        <form onSubmit={submit} className="card col login-card">
          <h1 className="h2" style={{ fontSize: 24 }}>{reg ? t('Регистрация') : t('Вход')}</h1>
          <label className="lbl">
            {t('Логин')}
            <input className="field" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} required minLength={3} maxLength={32} autoFocus />
            {reg ? <span className="faint" style={{ fontSize: 13, fontWeight: 400 }}>{t('Латиница, цифры, точка, дефис')}</span> : null}
          </label>
          {reg && needEmail ? (
            <label className="lbl">
              {t('Почта')}
              <input className="field" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} placeholder="you@example.com" />
              <span className="faint" style={{ fontSize: 13, fontWeight: 400 }}>{t('Пришлём ссылку для подтверждения. Нужна и для сброса пароля, другим не показывается.')}</span>
            </label>
          ) : null}
          {reg ? (
            <label className="lbl">
              {t('Как тебя называть')}
              <input className="field" autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Необязательно" />
            </label>
          ) : null}
          <label className="lbl">
            <span className="row" style={{ justifyContent: 'space-between' }}>{t('Пароль')}{!reg ? <button type="button" className="link-btn" style={{ fontSize: 13, fontWeight: 500 }} onClick={() => { setReset('ask'); setErr(''); setPassword(''); }}>{t('Забыли пароль?')}</button> : null}</span>
            <input className="field" type="password" autoComplete={reg ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={reg ? 8 : 1} maxLength={1024} />
            {reg ? <span className="faint" style={{ fontSize: 13, fontWeight: 400 }}>{t('Не короче 8 символов')}</span> : null}
          </label>
          {reg && siteKey ? <HumanCheck siteKey={siteKey} onToken={setHuman} nonce={humanTry} /> : null}
          {err ? <div className="err" role="alert" style={{ fontSize: 15 }}>{err}</div> : null}
          {unverified ? <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}><button type="button" className="btn ghost sm" disabled={busy} onClick={resend}>{t('Прислать письмо ещё раз')}</button>{info ? <span className="faint" style={{ fontSize: 13 }}>{info}</span> : null}</div> : null}
          <button className="btn primary" disabled={busy || (reg && needHuman)} type="submit">{busy ? t('Секунду…') : reg ? t('Создать аккаунт') : t('Войти')}</button>
          {!reg && passkeysSupported() ? (
            <>
              <div className="or-line"><span>{t('или')}</span></div>
              <button type="button" className="btn ghost" disabled={busy} onClick={viaKey}><I.lock size={16} />{t('Войти по ключу доступа')}</button>
            </>
          ) : null}
          <div className="muted" style={{ fontSize: 15, textAlign: 'center' }}>
            {reg ? <>{t('Уже есть аккаунт?')} <Link className="link" to={'/login' + (next !== '/' ? '?next=' + encodeURIComponent(next) : '')}>{t('Войти')}</Link></> : <>{t('Нет аккаунта?')} <Link className="link" to={'/register' + (next !== '/' ? '?next=' + encodeURIComponent(next) : '')}>{t('Зарегистрироваться')}</Link></>}
          </div>
        </form>
      </main>
    </div>
  );
}
