import { describe, expect, it, vi } from 'vitest';
import { getGuide } from './guide';
import type { Env } from '../env';
import type { AnimeFull, Guide } from '../../shared/types';

const a = { id: 123, title: 'Test', viewingOrder: [], episodes: { count: 24 } } as unknown as AnimeFull;
function occupiedEnv(previous?: Guide) {
  const run = vi.fn().mockResolvedValue({ meta: { changes: 0 } });
  const first = vi.fn().mockResolvedValue(previous ? { data: JSON.stringify(previous) } : null);
  const prepare = vi.fn().mockReturnValue({ bind: () => ({ first, run }) });
  return { env: { DB: { prepare } } as unknown as Env, run };
}
describe('guide generation lease', () => {
  it('returns a retryable conflict when another worker is generating a new guide', async () => {
    const { env, run } = occupiedEnv();
    await expect(getGuide(env, a)).rejects.toMatchObject({ status: 409 });
    expect(run).toHaveBeenCalledTimes(1);
  });
  it('returns existing data if another worker is rebuilding', async () => {
    const previous = { animeId: 123, arcs: [], fillers: [], order: [], notes: [], total: 24, updatedAt: 1, incomplete: true, source: 'auto', arcsApprox: false } as Guide;
    const { env } = occupiedEnv(previous);
    expect(await getGuide(env, a, { rebuild: true })).toEqual(previous);
  });
});
