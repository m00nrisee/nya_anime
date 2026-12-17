import { describe, expect, it } from 'vitest';
import { cleanArcs } from './guide';

describe('guide arc validation', () => {
  const first = { name: 'Начало', from: 1, to: 10 };
  const last = { name: 'Финал', from: 11, to: 24 };
  it('accepts complete coverage and sorts ranges', () => {
    expect(cleanArcs([last, first], 24)).toEqual([first, last]);
  });
  it('rejects partial coverage', () => {
    expect(cleanArcs([first], 24)).toEqual([]);
  });
  it('rejects gaps and overlaps', () => {
    expect(cleanArcs([first, { ...last, from: 12 }], 24)).toEqual([]);
    expect(cleanArcs([first, { ...last, from: 10 }], 24)).toEqual([]);
  });
  it('rejects invalid bounds without silently clipping', () => {
    expect(cleanArcs([{ ...first, from: 0 }, last], 24)).toEqual([]);
    expect(cleanArcs([first, { ...last, to: 25 }], 24)).toEqual([]);
  });
  it('rejects malformed output', () => {
    expect(cleanArcs(null, 24)).toEqual([]);
    expect(cleanArcs([null], 24)).toEqual([]);
    expect(cleanArcs([{ name: '', from: 1, to: 24 }], 24)).toEqual([]);
    expect(cleanArcs([{ name: 'Arc', from: 1, to: 24.5 }], 24)).toEqual([]);
  });
});
