import type { Author } from '../../shared/community';

/** Аватар: постер любимого тайтла или первая буква имени. */
export function Avatar({ a, size = 36 }: { a: Pick<Author, 'displayName' | 'avatar'> | null; size?: number }) {
  const letter = a ? Array.from(a.displayName)[0]?.toUpperCase() || 'N' : '?';
  if (a?.avatar) return <img className="ava" src={a.avatar} alt="" loading="lazy" style={{ width: size, height: size }} />;
  return <span className="ava ava-letter" aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}>{letter}</span>;
}
