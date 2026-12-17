import { describe, expect, it, vi } from 'vitest';
import { limitAuth } from './auth-limit';
import type { Env } from '../env';

const req = new Request('https://example.test/api/auth/login', { headers: { 'cf-connecting-ip': '192.0.2.1' } });
function fakeEnv(changes: number) {
  const run = vi.fn().mockResolvedValue({ meta: { changes } });
  const bind = vi.fn().mockReturnValue({ run });
  const prepare = vi.fn().mockReturnValue({ bind });
  return { env: { DB: { prepare } } as unknown as Env, bind };
}
describe('authentication request limits', () => {
  it('allows a reserved request', async () => {
    const { env, bind } = fakeEnv(1);
    await expect(limitAuth(req, env, 'login')).resolves.toBeUndefined();
    expect(bind.mock.calls[0][0]).toMatch(/^[a-f0-9]{64}$/);
  });
  it('rejects exhausted request limits', async () => {
    await expect(limitAuth(req, fakeEnv(0).env, 'login')).rejects.toMatchObject({ status: 429 });
  });
  it('uses separate counters for registration and login', async () => {
    const { env, bind } = fakeEnv(1);
    await limitAuth(req, env, 'register');
    await limitAuth(req, env, 'login');
    expect(bind.mock.calls[0][0]).not.toBe(bind.mock.calls[1][0]);
  });
  it('uses a distinct pair bucket for different logins from the same address', async () => {
    const { env, bind } = fakeEnv(1);
    await limitAuth(req, env, 'login', 'alice');
    await limitAuth(req, env, 'login', 'bob');
    expect(bind.mock.calls[0][0]).toBe(bind.mock.calls[2][0]);
    expect(bind.mock.calls[1][0]).not.toBe(bind.mock.calls[3][0]);
  });
  it('normalizes login casing for the pair budget', async () => {
    const { env, bind } = fakeEnv(1);
    await limitAuth(req, env, 'login', 'Alice');
    await limitAuth(req, env, 'login', 'alice');
    expect(bind.mock.calls[1][0]).toBe(bind.mock.calls[3][0]);
  });
});
