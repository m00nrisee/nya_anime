/** Описание публикации для карточки на главной: столько текста помещается в 3–5 коротких строк. */
export const TEASER_MAX = 150;
const isHeading = (line: string) => /\p{L}/u.test(line) && line === line.toUpperCase();

/** Короткое описание одной строкой: без заголовков разделов заглавными буквами, обрезано по предложению или целому слову. */
export function teaser(body: string, max = TEASER_MAX): string {
  const lines = body.split('\n').map((l) => l.trim()).filter(Boolean);
  const text = (lines.filter((l) => !isHeading(l)).join(' ') || lines.join(' ')).replace(/\s+/g, ' ');
  if (text.length <= max) return text;
  // Законченное предложение лучше обрывка следующего, если оно занимает большую часть места
  const sentence = /^.*[.!?…](?=\s)/.exec(text.slice(0, max + 1))?.[0];
  if (sentence && sentence.length >= max * 0.6) return sentence;
  const cut = text.slice(0, max), word = text[max] === ' ' ? cut : cut.replace(/\s\S*$/, '');
  return word.replace(/[\s.,:;—–-]+$/, '') + '…';
}
