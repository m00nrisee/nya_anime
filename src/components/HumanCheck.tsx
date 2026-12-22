// Галочка «я не бот» (Cloudflare Turnstile). Показывается, только если сервер выдал публичный ключ.
import { useEffect, useRef, useState } from 'react';
import { t } from '../lib/i18n';

type TurnstileApi = {
  render(el: HTMLElement, o: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
};
declare global { interface Window { turnstile?: TurnstileApi } }

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<TurnstileApi> | null = null;
const load = () => (loading ??= new Promise<TurnstileApi>((ok, fail) => {
  if (window.turnstile) return ok(window.turnstile);
  const s = document.createElement('script');
  s.src = SRC;
  s.async = true;
  s.onload = () => (window.turnstile ? ok(window.turnstile) : fail(new Error('turnstile')));
  s.onerror = () => { loading = null; fail(new Error('turnstile')); };
  document.head.appendChild(s);
}));

/** nonce меняется после неудачной отправки — галочку нужно пройти заново (ответ одноразовый). */
export function HumanCheck({ siteKey, onToken, nonce = 0 }: { siteKey: string; onToken: (t: string) => void; nonce?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);
  const cb = useRef(onToken);
  cb.current = onToken;
  useEffect(() => {
    let gone = false;
    load().then((ts) => {
      if (gone || !box.current) return;
      const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
      id.current = ts.render(box.current, {
        sitekey: siteKey,
        theme,
        language: 'ru',
        callback: (t: string) => cb.current(t),
        'expired-callback': () => cb.current(''),
        'error-callback': () => { cb.current(''); },
      });
    }).catch(() => { cb.current(''); if (!gone) setFailed(true); });
    return () => { gone = true; if (id.current && window.turnstile) window.turnstile.remove(id.current); id.current = null; };
  }, [siteKey]);
  useEffect(() => {
    if (nonce && id.current && window.turnstile) { cb.current(''); window.turnstile.reset(id.current); }
  }, [nonce]);
  return (
    <>
      <div ref={box} className="human-check" hidden={failed} />
      {failed ? <div className="err" role="alert" style={{ fontSize: 14 }}>{t('Не загрузилась проверка «я не бот». Отключи блокировщик рекламы для сайта или смени сеть и обнови страницу.')}</div> : null}
    </>
  );
}
