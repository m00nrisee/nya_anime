import { describe, expect, it } from 'vitest';
import { createD1 } from '../test/d1';

const { default: worker } = await import('../index');

describe('ТВ-версия закрыта', () => {
  it.each(['code', 'poll', 'approve'])('/api/tv/%s недоступен', async (name) => {
    const res = await worker.fetch(
      new Request('https://nya.test/api/tv/' + name, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }),
      { DB: createD1() } as any, { waitUntil() {} } as any);
    expect(res.status).toBe(404);
  });
});
