import { describe, expect, it } from 'vitest';
import { DEFAULT_HOME, DEFAULT_UI, HOME_BLOCKS, readDesign, readUiPrefs } from './uiPrefs';

describe('конструктор оформления', () => {
  it('принимает только заданные варианты и #rrggbb', () => {
    const p = readUiPrefs({ accentHex: '#A3E635', radius: 'round', btnShape: 'square', btnStyle: 'outline', cards: 'glass', typeface: 'mono' });
    expect(p).toMatchObject({ accentHex: '#a3e635', radius: 'round', btnShape: 'square', btnStyle: 'outline', cards: 'glass', typeface: 'mono' });
    const bad = readUiPrefs({ accentHex: 'red;background:url(x)', radius: 'x', typeface: 'Comic Sans', cards: '<b>' });
    expect(bad).toMatchObject({ accentHex: '', radius: DEFAULT_UI.radius, typeface: DEFAULT_UI.typeface, cards: DEFAULT_UI.cards });
  });
  it('главная по умолчанию: онгоинги, расписание, новости, в планах, популярное', () => {
    expect(readUiPrefs({}).home).toEqual(['ongoing', 'schedule', 'news', 'planned', 'top']);
    expect(DEFAULT_UI.home).toEqual(DEFAULT_HOME);
    // Старые настройки без изменений — тоже новая главная
    expect(readUiPrefs({ homeOrder: ['continue', 'news', 'schedule', 'ongoing', 'planned', 'top', 'personal', 'friends'], homeHidden: [] }).home).toEqual(DEFAULT_HOME);
  });
  it('блоки главной: без чужих и повторов, пустой список допустим', () => {
    expect(readUiPrefs({ home: ['top', 'evil', 'top', 'charweek'] }).home).toEqual(['top', 'charweek']);
    expect(readUiPrefs({ home: [] }).home).toEqual([]);
    expect(HOME_BLOCKS.length).toBeGreaterThan(DEFAULT_HOME.length);
  });
  it('переносит изменённые старые настройки главной', () => {
    expect(readUiPrefs({ homeOrder: ['top', 'news'], homeHidden: ['planned', 'x'] }).home).toEqual(['top', 'news', 'continue', 'schedule', 'ongoing', 'personal', 'friends']);
  });
  it('общий дизайн не несёт порядок блоков', () => {
    const d = readDesign({ radius: 'sharp', home: ['top'] }) as Record<string, unknown>;
    expect(d.radius).toBe('sharp');
    expect(d.home).toBeUndefined();
  });
});
