import { describe, expect, it } from 'vitest';
import { validateWatchOrder } from './watchOrderValidation';
import type { ViewingItem } from '../../shared/types';
const titles: ViewingItem[] = [1,2,3].map(id => ({ id, title: String(id), url: String(id), year: null, kind: null, note: null, current: false, poster: null }));
const step = (id: number, optional = false) => ({ id, optional, note: 'после сезона' });
describe('watch order validation', () => {
  it('keeps recommended order independent of release order', () => {
    const items = [step(3),step(1),step(2,true)];
    expect(validateWatchOrder({items},titles)).toEqual({items});
  });
  it('rejects unknown IDs', () => expect(validateWatchOrder({items:[step(1),step(2),step(9)]},titles)).toBeUndefined());
  it('rejects duplicates', () => expect(validateWatchOrder({items:[step(1),step(2),step(2)]},titles)).toBeUndefined());
  it('rejects incomplete lists', () => expect(validateWatchOrder({items:[step(1),step(2)]},titles)).toBeUndefined());
  it('rejects all optional entries', () => expect(validateWatchOrder({items:[step(1,true),step(2,true),step(3,true)]},titles)).toBeUndefined());
  it('rejects malformed output', () => expect(validateWatchOrder({items:[step(1),null,step(3)]},titles)).toBeUndefined());
});
