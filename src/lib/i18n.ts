// Язык интерфейса. Исходный язык сайта — русский; английский перевод покрывает оболочку
// (меню, заголовки, настройки, вход). Ключ словаря — русская строка: нет перевода — показываем как есть.
import { currentPrefs, usePrefs } from './prefs';
import { EN } from './i18n.en';

export const lang = () => currentPrefs().lang;
/** Перевести строку интерфейса на выбранный язык. */
export function t(ru: string): string {
  if (currentPrefs().lang !== 'en') return ru;
  return EN[ru] ?? ru;
}
/** То же, но с подписью на изменение языка. */
export function useT() {
  usePrefs();
  return t;
}
