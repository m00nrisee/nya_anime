import { describe, expect, it } from 'vitest';
import { DEFAULT_UI, HOME_BLOCKS, readDesign, readUiPrefs } from './uiPrefs';

describe('конструктор оформления', () => {
  it('принимает только заданные варианты и #rrggbb', () => {
    const p = readUiPrefs({ accentHex: '#A3E635', radius: 'round', btnShape: 'square', btnStyle: 'outline', cards: 'glass', typeface: 'mono' });
    expect(p).toMatchObject({ accentHex: '#a3e635', radius: 'round', btnShape: 'square', btnStyle: 'outline', cards: 'glass', typeface: 'mono' });
    const bad = readUiPrefs({ accentHex: 'red;background:url(x)', radius: 'x', typeface: 'Comic Sans', cards: '<b>' });
    expect(bad).toMatchObject({ accentHex: '', radius: DEFAULT_UI.radius, typeface: DEFAULT_UI.typeface, cards: DEFAULT_UI.cards });
  });
  it('порядок блоков главной: без чужих и повторов, недостающие в конце', () => {
    const p = readUiPrefs({ homeOrder: ['top', 'evil', 'top', 'news'], homeHidden: ['planned', 'x'] });
    expect(p.homeOrder.slice(0, 2)).toEqual(['top', 'news']);
    expect([...p.homeOrder].sort()).toEqual(HOME_BLOCKS.map((b) => b.id).sort());
    expect(p.homeHidden).toEqual(['planned']);
  });
  it('общий дизайн не несёт порядок блоков', () => {
    const d = readDesign({ radius: 'sharp', homeOrder: ['top'] }) as Record<string, unknown>;
    expect(d.radius).toBe('sharp');
    expect(d.homeOrder).toBeUndefined();
  });
});
