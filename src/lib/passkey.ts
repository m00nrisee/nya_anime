import { api } from './api';
import type { User } from '../../shared/types';

const toB64u = (b: ArrayBuffer) => {
  let s = '';
  for (const c of new Uint8Array(b)) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

export const passkeysSupported = () => typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials;

/** Понятный текст вместо технических ошибок браузера. */
function explain(e: any): Error {
  if (e?.name === 'NotAllowedError') return new Error('Отменено или время вышло');
  if (e?.name === 'InvalidStateError') return new Error('Этот ключ уже добавлен');
  if (e?.name === 'SecurityError') return new Error('Ключи доступа работают только на сайте с https');
  return e instanceof Error ? e : new Error('Не удалось');
}

/** Создать ключ доступа на этом устройстве и привязать к аккаунту. */
export async function addPasskey(name: string) {
  const o = await api.post<any>('/api/me/passkeys/options');
  let cred: PublicKeyCredential;
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        ...o,
        challenge: fromB64u(o.challenge),
        user: { ...o.user, id: fromB64u(o.user.id) },
        excludeCredentials: o.excludeCredentials.map((c: any) => ({ ...c, id: fromB64u(c.id) })),
      },
    })) as PublicKeyCredential;
  } catch (e) { throw explain(e); }
  const r = cred.response as AuthenticatorAttestationResponse;
  const pub = r.getPublicKey?.();
  if (!pub || !r.getAuthenticatorData) throw new Error('Браузер слишком старый для ключей доступа — обнови его');
  await api.post('/api/me/passkeys', {
    id: toB64u(cred.rawId), name, alg: r.getPublicKeyAlgorithm(), publicKey: toB64u(pub),
    authenticatorData: toB64u(r.getAuthenticatorData()), clientDataJSON: toB64u(r.clientDataJSON),
  });
}

/** Вход по ключу доступа (без логина: браузер сам предложит сохранённые ключи). */
export async function loginWithPasskey() {
  const o = await api.post<{ challenge: string; rpId: string; userVerification: UserVerificationRequirement; timeout: number }>('/api/auth/passkey/options', {});
  let cred: PublicKeyCredential;
  try {
    cred = (await navigator.credentials.get({ publicKey: { challenge: fromB64u(o.challenge), rpId: o.rpId, userVerification: o.userVerification, timeout: o.timeout } })) as PublicKeyCredential;
  } catch (e) { throw explain(e); }
  const r = cred.response as AuthenticatorAssertionResponse;
  return api.post<{ user: User }>('/api/auth/passkey', {
    id: toB64u(cred.rawId), authenticatorData: toB64u(r.authenticatorData), clientDataJSON: toB64u(r.clientDataJSON), signature: toB64u(r.signature),
  });
}
