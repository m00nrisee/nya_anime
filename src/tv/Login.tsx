// Вход на телевизоре: код и QR (подтверждение на сайте с телефона) или логин и пароль экранной клавиатурой.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import qrcode from 'qrcode-generator';
import type { User } from '../../shared/types';
import { I } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Keyboard } from './Keyboard';
import { Btn, Loading } from './ui';

type Code = { code: string; secret: string; expiresAt: number; interval: number };

function Qr({ text }: { text: string }) {
  const svg = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return { n, d };
  }, [text]);
  return (
    <svg className="tv-qr" viewBox={`-2 -2 ${svg.n + 4} ${svg.n + 4}`} role="img" aria-label="QR-код со ссылкой для входа" shapeRendering="crispEdges">
      <rect x="-2" y="-2" width={svg.n + 4} height={svg.n + 4} fill="#fff" />
      <path d={svg.d} fill="#17141f" />
    </svg>
  );
}

export function TvLogin() {
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const [code, setCode] = useState<Code | null>(null);
  const [codeErr, setCodeErr] = useState('');
  const [n, setN] = useState(0);
  const done = (u: User) => { setUser(u); nav('/tv', { replace: true }); };
  const doneRef = useRef(done);
  doneRef.current = done;

  useEffect(() => { if (user) nav('/tv', { replace: true }); }, [user, nav]);

  // Код живёт 10 минут; устарел — берём новый. ТВ спрашивает сервер раз в несколько секунд.
  useEffect(() => {
    let alive = true;
    let timer = 0;
    setCode(null);
    setCodeErr('');
    api.post<Code>('/api/tv/code').then((c) => {
      if (!alive) return;
      setCode(c);
      const poll = async () => {
        if (!alive) return;
        if (Date.now() / 1000 > c.expiresAt) { setN((x) => x + 1); return; }
        try {
          const r = await api.post<{ pending?: boolean; user?: User }>('/api/tv/poll', { secret: c.secret });
          if (!alive) return;
          if (r.user) return doneRef.current(r.user);
        } catch (e) {
          if (e instanceof ApiError && e.status === 410) { setN((x) => x + 1); return; }
        }
        timer = window.setTimeout(poll, c.interval * 1000);
      };
      timer = window.setTimeout(poll, c.interval * 1000);
    }).catch((e) => alive && setCodeErr(e.message));
    return () => { alive = false; window.clearTimeout(timer); };
  }, [n]);

  const link = code ? `${location.origin}/tv-code?c=${code.code}` : '';
  return (
    <div className="tv-page tv-pad tv-login">
      <section className="tv-login-code">
        <h1 className="tv-h1">Вход с телефона</h1>
        <p className="tv-muted">Наведи камеру на QR или открой <b>{location.host}/tv-code</b> там, где ты уже вошёл, и введи код.</p>
        <div className="tv-code-box">
          {code ? <Qr text={link} /> : <div className="tv-qr ghost">{codeErr ? null : <Loading />}</div>}
          <div>
            <div className="tv-code" aria-label={code ? 'Код ' + code.code.split('').join(' ') : undefined}>{code?.code || '····-····'}</div>
            <p className="tv-muted">{codeErr || 'Код обновится сам через 10 минут.'}</p>
            {codeErr ? <Btn icon={<I.refresh size={28} />} onClick={() => setN((x) => x + 1)}>Новый код</Btn> : null}
          </div>
        </div>
      </section>
      <PasswordLogin onDone={done} />
    </div>
  );
}

function PasswordLogin({ onDone }: { onDone: (u: User) => void }) {
  const [field, setField] = useState<'login' | 'password'>('login');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = field === 'login' ? setLogin : setPassword;
  const submit = async () => {
    if (!login.trim() || !password) { setErr('Введи логин и пароль'); return; }
    setBusy(true);
    setErr('');
    try {
      const r = await api.post<{ user: User }>('/api/auth/login', { login: login.trim(), password });
      onDone(r.user);
    } catch (e: any) {
      setErr(e instanceof ApiError && e.status === 403 ? 'Сначала подтверди почту — ссылка в письме.' : e.message);
    } finally { setBusy(false); }
  };
  return (
    <section className="tv-login-pass">
      <h2 className="tv-h2">Логин и пароль</h2>
      <div className="tv-fields" data-tv-row="">
        <button type="button" className={'tv-field' + (field === 'login' ? ' on' : '')} data-tv="" onClick={() => setField('login')} onFocus={() => setField('login')}>
          <span className="tv-field-lbl">Логин</span>
          <span className={'tv-field-val' + (login ? '' : ' is-empty')}>{login || 'логин'}{field === 'login' ? <i className="tv-caret" /> : null}</span>
        </button>
        <button type="button" className={'tv-field' + (field === 'password' ? ' on' : '')} data-tv="" onClick={() => setField('password')} onFocus={() => setField('password')}>
          <span className="tv-field-lbl">Пароль</span>
          <span className={'tv-field-val' + (password ? '' : ' is-empty')}>{password ? '•'.repeat(Math.min(password.length, 24)) : 'пароль'}{field === 'password' ? <i className="tv-caret" /> : null}</span>
        </button>
      </div>
      <Keyboard key={field} start="en" layouts={['en', 'num', 'ru']} onKey={(c) => set((v) => (v + c).slice(0, field === 'login' ? 64 : 1024))} onErase={() => set((v) => v.slice(0, -1))} onClear={() => set('')}
        onDone={field === 'login' ? () => setField('password') : submit} doneLabel={field === 'login' ? 'Дальше' : busy ? 'Входим…' : 'Войти'} />
      <p className="tv-err" role="alert">{err}</p>
    </section>
  );
}
