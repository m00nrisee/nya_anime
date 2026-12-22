// Почта аккаунта: подтверждение при регистрации, повторное письмо, сброс пароля по ссылке, смена адреса.
import { turnstileSiteKey } from './turnstile';
import type { Ctx } from '../routes';
import type { Env } from '../env';
import { hashPassword, requireUser, safeEqual, toUser, userById } from './auth';
import { limitAction, limitAuth } from './auth-limit';
import { HttpError, bad, body, json, now, type Router } from './http';
import { consumeToken, EMAIL_RE, issueToken, MAILS, mailEnabled, maskEmail, normEmail, sendMail } from './mail';
import { openSession } from './securityRoutes';

export async function sendVerify(env: Env, origin: string, userId: number, login: string, email: string) {
  const raw = await issueToken(env, userId, 'verify', email);
  await sendMail(env, email, MAILS.verify(origin + '/verify-email?token=' + raw, login));
}

const BAD_LINK = 'Ссылка устарела или уже использована. Запроси новую.';

export function registerEmailRoutes(router: Router<Ctx>) {
  /** Что умеет сервер — форма регистрации спрашивает почту, только если письма уходят. */
  router.get('/api/auth/config', async (_req, { env }) => json({ email: mailEnabled(env), turnstile: turnstileSiteKey(env) }));

  /** Переход по ссылке из письма: подтверждение регистрации (сразу входим) или нового адреса. */
  router.post('/api/auth/email/verify', async (req, { env, url }) => {
    await limitAuth(req, env, 'login', 'email-verify');
    const row = await consumeToken(env, (await body<{ token?: string }>(req)).token, ['verify', 'change']);
    if (!row) throw bad(BAD_LINK);
    const t = now();
    if (row.kind === 'change') {
      const taken = await env.DB.prepare('SELECT 1 FROM users WHERE email = ? AND id != ?').bind(row.email, row.user_id).first();
      if (taken) throw bad('Этот адрес уже привязан к другому аккаунту');
      await env.DB.prepare('UPDATE users SET email = ?, email_verified_at = ?, email_pending = 0 WHERE id = ?').bind(row.email, t, row.user_id).run();
      return json({ kind: 'change', email: maskEmail(row.email) });
    }
    const r = await env.DB.prepare('UPDATE users SET email_verified_at = ?, email_pending = 0 WHERE id = ? AND email = ?').bind(t, row.user_id, row.email).run();
    if (!r.meta.changes) throw bad(BAD_LINK);
    const cookie = await openSession(env, req, row.user_id, url.protocol === 'https:', 'register');
    return json({ kind: 'verify', user: toUser((await userById(env, row.user_id))!) }, { headers: { 'set-cookie': cookie } });
  });

  /** Прислать письмо ещё раз. Ответ одинаковый — чтобы нельзя было проверять логины. */
  router.post('/api/auth/email/resend', async (req, { env, url }) => {
    const login = String((await body<{ login?: string }>(req)).login || '').trim().slice(0, 254);
    await limitAuth(req, env, 'login', 'resend:' + login);
    const answer = { ok: true, message: 'Если аккаунт ждёт подтверждения, новое письмо уже в пути. Проверь «Спам».' };
    if (!login || !mailEnabled(env)) return json(answer);
    const u = await env.DB.prepare(`SELECT id, login, email FROM users WHERE ${login.includes('@') ? 'email' : 'login'} = ? AND email_pending = 1`)
      .bind(login.includes('@') ? normEmail(login) : login).first<{ id: number; login: string; email: string }>();
    if (u && (await limitAction(env, 'mail:verify:' + u.id, 4, 3600, '').then(() => true, () => false))) {
      await sendVerify(env, url.origin, u.id, u.login, u.email).catch(() => console.warn('Verify mail failed'));
    }
    return json(answer);
  });

  /** Новый пароль по ссылке из письма: все прошлые сеансы завершаются. */
  router.post('/api/auth/reset/email', async (req, { env, url }) => {
    const b = await body<{ token?: string; password?: string }>(req);
    await limitAuth(req, env, 'login', 'reset-mail');
    const password = String(b.password || '');
    if (password.length < 8 || password.length > 1024) throw bad('Пароль: от 8 до 1024 символов');
    const row = await consumeToken(env, b.token, ['reset']);
    if (!row) throw bad(BAD_LINK);
    const n = await hashPassword(password);
    // Письмо дошло до ящика — значит, адрес настоящий
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET pass_hash = ?, pass_salt = ?, email_verified_at = COALESCE(email_verified_at, ?), email_pending = 0 WHERE id = ? AND email = ?').bind(n.hash, n.salt, now(), row.user_id, row.email),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.user_id),
      env.DB.prepare("DELETE FROM email_tokens WHERE user_id = ? AND kind = 'reset'").bind(row.user_id),
    ]);
    const cookie = await openSession(env, req, row.user_id, url.protocol === 'https:', 'reset');
    return json({ user: toUser((await userById(env, row.user_id))!) }, { headers: { 'set-cookie': cookie } });
  });

  /** Указать или сменить почту: нужен текущий пароль, адрес меняется только после подтверждения. */
  router.put('/api/me/email', async (req, { env, url }) => {
    const u = await requireUser(req, env);
    if (!mailEnabled(env)) throw new HttpError(503, 'Почта на сервере ещё не настроена');
    const b = await body<{ email?: string; password?: string }>(req);
    const email = normEmail(b.email);
    if (!EMAIL_RE.test(email)) throw bad('Похоже, в адресе опечатка');
    const row = await env.DB.prepare('SELECT pass_hash, pass_salt, email FROM users WHERE id = ?').bind(u.id).first<{ pass_hash: string; pass_salt: string; email: string | null }>();
    const { hash } = await hashPassword(String(b.password || '').slice(0, 1024), row!.pass_salt);
    if (!safeEqual(hash, row!.pass_hash)) throw new HttpError(403, 'Неверный пароль');
    if (row!.email === email && u.email_verified_at) throw bad('Это и так твоя почта');
    if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ? AND id != ?').bind(email, u.id).first()) throw bad('Этот адрес уже привязан к другому аккаунту');
    await limitAction(env, 'mail:change:' + u.id, 5, 3600, 'Писем уже достаточно — попробуй через час');
    const raw = await issueToken(env, u.id, 'change', email);
    await sendMail(env, email, MAILS.change(url.origin + '/verify-email?token=' + raw, u.login));
    return json({ sent: true, email: maskEmail(email) });
  });
}
