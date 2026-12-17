import { describe, expect, it, vi } from 'vitest';
import { body, Router } from './http';
import { takeAiQuota } from './ai';
import type { Env } from '../env';
import type { UserRow } from './auth';

describe('request validation', () => {
  it('accepts JSON objects', async () => {
    expect(await body(new Request('https://example.test', { method: 'POST', body: '{"ok":true}' }))).toEqual({ ok: true });
  });
  it('rejects non-object JSON', async () => {
    for (const value of ['null', '[]', '1', '"text"']) {
      await expect(body(new Request('https://example.test', { method: 'POST', body: value }))).rejects.toMatchObject({ status: 400 });
    }
  });
  it('rejects malformed encoded route parameters', () => {
    const router = new Router();
    router.get('/item/:id', () => new Response());
    expect(() => router.match('GET', '/item/%ZZ')).toThrow();
  });
});

describe('AI quota', () => {
  const user = { id: 1, role: 'user' } as UserRow;
  function mockEnv(changes: number) {
    const run = vi.fn().mockResolvedValue({ meta: { changes } });
    const bind = vi.fn().mockReturnValue({ run });
    const prepare = vi.fn().mockReturnValue({ bind });
    return { env: { DB: { prepare }, AI_DAILY_LIMIT: '30' } as unknown as Env, prepare, bind };
  }
  it('accepts an atomic quota reservation', async () => {
    const { env, prepare, bind } = mockEnv(1);
    await expect(takeAiQuota(env, user)).resolves.toBeUndefined();
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(bind.mock.calls[0][4]).toBe(30);
  });
  it('rejects a reservation when no row was updated', async () => {
    const { env } = mockEnv(0);
    await expect(takeAiQuota(env, user)).rejects.toMatchObject({ status: 429 });
  });
  it('preserves administrator quota policy', async () => {
    const { env, prepare } = mockEnv(0);
    await takeAiQuota(env, { ...user, role: 'admin' });
    expect(prepare).not.toHaveBeenCalled();
  });
});
