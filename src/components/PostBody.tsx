// Текст публикации с картинками: строка «[img:ключ]» превращается в картинку на всю ширину.
import { Fragment } from 'react';
import { imgUrl } from '../../shared/news';
import { cleanText } from '../lib/filters';

const LINE = /^\s*\[img:([0-9a-f]{32})\]\s*$/;
const ANY = /(\[img:[0-9a-f]{32}\])/;

/** Делит текст на куски: обычный текст и картинки (картинка — только на отдельной строке). */
export function splitPost(body: string): ({ text: string } | { img: string })[] {
  const out: ({ text: string } | { img: string })[] = [];
  let buf: string[] = [];
  const flush = () => { const t = buf.join('\n').replace(/^\n+|\n+$/g, ''); if (t) out.push({ text: t }); buf = []; };
  for (const raw of body.split('\n')) {
    // Несколько меток в одной строке — разносим по своим строкам
    for (const line of raw.split(ANY).filter((x, i, a) => x !== '' || a.length === 1)) {
      const m = LINE.exec(line);
      if (m) { flush(); out.push({ img: m[1] }); } else buf.push(line);
    }
  }
  flush();
  return out;
}

export function PostBody({ body, title }: { body: string; title: string }) {
  const parts = splitPost(body);
  let n = 0;
  return (
    <div className="post-body">
      {parts.map((p, i) => 'img' in p ? (
        <figure key={i} className="post-fig">
          <a href={imgUrl(p.img)} target="_blank" rel="noreferrer" aria-label="Открыть картинку целиком">
            <img src={imgUrl(p.img)} alt={`${title}: картинка ${++n}`} loading="lazy" decoding="async" />
          </a>
        </figure>
      ) : <Fragment key={i}><p className="news-body">{cleanText(p.text)}</p></Fragment>)}
    </div>
  );
}
