/** Обязательные страницы сайта: общие данные для страниц документов и подвала. */
export type LegalKind = 'about' | 'rules' | 'privacy' | 'copyright';
export const LEGAL_TABS: [LegalKind, string][] = [
  ['about', 'О проекте'],
  ['rules', 'Правила'],
  ['privacy', 'Конфиденциальность'],
  ['copyright', 'Правообладателям'],
];
/** Кому писать по вопросам сайта, нарушениям и правам. */
export const OWNER_HANDLE = 'm00nrisee';
export const UPDATED = '19 декабря 2026';
