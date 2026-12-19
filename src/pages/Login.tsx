import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { User } from '../../shared/types';
import { Ambient } from '../components/ui';
import { api } from '../lib/api';
import { browserZone } from '../lib/zone';
import { useAuth } from '../lib/auth';
import { loginWithPasskey, passkeysSupported } from '../lib/passkey';
import { I } from '../components/ui';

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
  const reg = mode === 'register';
  const next = sp.get('next')?.startsWith('/') ? sp.get('next')! : '/';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const r = await api.post<{ user: User }>(reg ? '/api/auth/register' : '/api/auth/login', reg ? { login, name, password, tz: browserZone() } : { login, password });
      setUser(r.user);
      nav(next, { replace: true });
    } catch (e: any) {
      setErr(e.message);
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
        const r = await api.post<{ message: string }>('/api/auth/reset/start', { login });
        setInfo(r.message);
        setReset('code');
      } else done((await api.post<{ user: User }>('/api/auth/reset/finish', { login, code, password })).user);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  if (!reg && reset) return (
    <div className="page">
      <Ambient />
      <main className="wrap" style={{ display: 'flex', justifyContent: 'center', paddingTop: 72 }}>
        <form onSubmit={resetSubmit} className="card col login-card">
          <h1 className="h2" style={{ fontSize: 24 }}>Новый пароль</h1>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            {reset === 'ask' ? 'Пришлём шестизначный код в Telegram, если он привязан к аккаунту. Без Telegram сбросить пароль пока может только владелец сайта.' : info}
          </p>
          <label className="lbl">
            Логин
            <input className="field" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} required minLength={3} maxLength={32} autoFocus={reset === 'ask'} readOnly={reset === 'code'} />
          </label>
          {reset === 'code' ? (
            <>
              <label className="lbl">
                Код из Telegram
                <input className="field code-field" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required minLength={6} maxLength={6} autoFocus placeholder="000000" />
              </label>
              <label className="lbl">
                Новый пароль
                <input className="field" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} maxLength={1024} />
                <span className="faint" style={{ fontSize: 13, fontWeight: 400 }}>Не короче 8 символов. Все остальные сеансы завершатся.</span>
              </label>
            </>
          ) : null}
          {err ? <div className="err" role="alert" style={{ fontSize: 15 }}>{err}</div> : null}
          <button className="btn primary" disabled={busy} type="submit">{busy ? 'Секунду…' : reset === 'ask' ? 'Прислать код' : 'Сохранить и войти'}</button>
          <div className="row" style={{ justifyContent: 'space-between', fontSize: 14 }}>
            <button type="button" className="link-btn" onClick={() => { setReset(null); setErr(''); setCode(''); }}>← Ко входу</button>
            {reset === 'code' ? <button type="button" className="link-btn" disabled={busy} onClick={() => { setReset('ask'); setCode(''); setErr(''); }}>Прислать заново</button> : null}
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
          <h1 className="h2" style={{ fontSize: 24 }}>{reg ? 'Регистрация' : 'Вход'}</h1>
          <label className="lbl">
            Логин
            <input className="field" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} required minLength={3} maxLength={32} autoFocus />
            {reg ? <span className="faint" style={{ fontSize: 13, fontWeight: 400 }}>Латиница, цифры, точка, дефис</span> : null}
          </label>
          {reg ? (
            <label className="lbl">
              Как тебя называть
              <input className="field" autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Необязательно" />
            </label>
          ) : null}
          <label className="lbl">
            <span className="row" style={{ justifyContent: 'space-between' }}>Пароль{!reg ? <button type="button" className="link-btn" style={{ fontSize: 13, fontWeight: 500 }} onClick={() => { setReset('ask'); setErr(''); setPassword(''); }}>Забыли пароль?</button> : null}</span>
            <input className="field" type="password" autoComplete={reg ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={reg ? 8 : 1} maxLength={1024} />
            {reg ? <span className="faint" style={{ fontSize: 13, fontWeight: 400 }}>Не короче 8 символов</span> : null}
          </label>
          {err ? <div className="err" role="alert" style={{ fontSize: 15 }}>{err}</div> : null}
          <button className="btn primary" disabled={busy} type="submit">{busy ? 'Секунду…' : reg ? 'Создать аккаунт' : 'Войти'}</button>
          {!reg && passkeysSupported() ? (
            <>
              <div className="or-line"><span>или</span></div>
              <button type="button" className="btn ghost" disabled={busy} onClick={viaKey}><I.lock size={16} />Войти по ключу доступа</button>
            </>
          ) : null}
          <div className="muted" style={{ fontSize: 15, textAlign: 'center' }}>
            {reg ? <>Уже есть аккаунт? <Link className="link" to={'/login' + (next !== '/' ? '?next=' + encodeURIComponent(next) : '')}>Войти</Link></> : <>Нет аккаунта? <Link className="link" to={'/register' + (next !== '/' ? '?next=' + encodeURIComponent(next) : '')}>Зарегистрироваться</Link></>}
          </div>
        </form>
      </main>
    </div>
  );
}
