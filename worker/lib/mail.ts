// Письма через Resend: подтверждение почты, сброс пароля, смена почты.
// Ключ — секрет RESEND_API_KEY; без него почтовые функции выключены, сайт работает как раньше.
import type { Env } from '../env';
import { randomToken, sha256 } from './auth';
import { HttpError, now } from './http';

export const mailEnabled = (env: Env) => !!env.RESEND_API_KEY;
export const EMAIL_RE = /^[^\s@<>()",;:]{1,64}@[a-z0-9.-]{1,180}\.[a-z]{2,24}$/i;
export const normEmail = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
/** m***a@gmail.com — чтобы не показывать адрес целиком. */
export const maskEmail = (e: string) => { const [n, d] = e.split('@'); return (n.length <= 2 ? n[0] + '*' : n[0] + '***' + n.at(-1)) + '@' + d; };

export type MailKind = 'verify' | 'reset' | 'change';
export const TOKEN_TTL: Record<MailKind, number> = { verify: 48 * 3600, reset: 30 * 60, change: 24 * 3600 };

/** Новая одноразовая ссылка: прежние того же вида у пользователя сгорают. В базе — только хеш. */
export async function issueToken(env: Env, userId: number, kind: MailKind, email: string) {
  const raw = randomToken(32), t = now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM email_tokens WHERE (user_id = ? AND kind = ?) OR expires_at < ?').bind(userId, kind, t),
    env.DB.prepare('INSERT INTO email_tokens (token_hash, user_id, kind, email, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(await sha256(raw), userId, kind, email, t + TOKEN_TTL[kind], t),
  ]);
  return raw;
}

/** Погасить ссылку: годится один раз и только до срока. */
export async function consumeToken(env: Env, raw: unknown, kinds: MailKind[]) {
  if (typeof raw !== 'string' || raw.length < 20 || raw.length > 100) return null;
  const hash = await sha256(raw);
  const row = await env.DB.prepare('SELECT user_id, kind, email, expires_at FROM email_tokens WHERE token_hash = ?').bind(hash).first<{ user_id: number; kind: MailKind; email: string; expires_at: number }>();
  if (!row) return null;
  await env.DB.prepare('DELETE FROM email_tokens WHERE token_hash = ?').bind(hash).run();
  if (row.expires_at < now() || !kinds.includes(row.kind)) return null;
  return row;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function layout(title: string, lead: string, button: string, link: string, note: string) {
  const html = `<!doctype html><html lang="ru"><body style="margin:0;background:#17141f;font-family:Segoe UI,Roboto,Arial,sans-serif;color:#f4f1fa">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#221d2c;border-radius:20px;padding:32px">
<tr><td style="font-size:26px;font-weight:800">Nya<span style="color:#ff5a6e">.</span></td></tr>
<tr><td style="padding-top:20px;font-size:20px;font-weight:700">${esc(title)}</td></tr>
<tr><td style="padding-top:10px;font-size:15px;line-height:1.55;color:#cfc8dc">${esc(lead)}</td></tr>
<tr><td style="padding-top:24px"><a href="${esc(link)}" style="display:inline-block;background:#ff5a6e;color:#fff;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:999px">${esc(button)}</a></td></tr>
<tr><td style="padding-top:22px;font-size:13px;line-height:1.5;color:#9a91aa">${esc(note)}<br><br>Если кнопка не нажимается, открой ссылку:<br><a href="${esc(link)}" style="color:#ff8a98;word-break:break-all">${esc(link)}</a></td></tr>
</table></td></tr></table></body></html>`;
  const text = `${title}\n\n${lead}\n\n${button}: ${link}\n\n${note}`;
  return { html, text };
}

export const MAILS = {
  verify: (link: string, login: string) => ({ subject: 'Подтверди почту на Nya Anime', ...layout('Почти готово!', `Аккаунт ${login} создан. Подтверди почту — и можно входить.`, 'Подтвердить почту', link, 'Ссылка действует 48 часов. Если ты не регистрировался(ась) на nyani.uk — просто удали это письмо.') }),
  reset: (link: string, login: string) => ({ subject: 'Сброс пароля на Nya Anime', ...layout('Новый пароль', `Кто-то (надеемся, ты) попросил сбросить пароль аккаунта ${login}.`, 'Задать новый пароль', link, 'Ссылка действует 30 минут и сработает один раз. Если это был не ты — ничего не делай, пароль останется прежним.') }),
  change: (link: string, login: string) => ({ subject: 'Подтверди новую почту на Nya Anime', ...layout('Новая почта', `Для аккаунта ${login} указали этот адрес. Подтверди, что он твой.`, 'Подтвердить адрес', link, 'Ссылка действует 24 часа. Если это был не ты — просто удали письмо.') }),
};

export async function sendMail(env: Env, to: string, mail: { subject: string; html: string; text: string }) {
  if (!env.RESEND_API_KEY) throw new HttpError(503, 'Почта на сервере ещё не настроена');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM || 'Nya Anime <no-reply@nyani.uk>', to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
  });
  if (!res.ok) throw new HttpError(502, 'Письмо не отправилось — попробуй чуть позже');
}
