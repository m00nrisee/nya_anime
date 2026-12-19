/** Адрес возврата после входа: только страницы этого сайта.
 * «//чужой.сайт», «/\чужой.сайт» и адреса со схемой браузер увёл бы на другой домен. */
export function safeNext(raw: string | null | undefined): string {
  const v = raw ?? '';
  if (!/^\/(?![/\\])/.test(v) || /[\u0000-\u001f\\]/.test(v)) return '/';
  return v;
}
