import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';

type Item = { url: string; mine?: { status?: string } | null };

/** Случайный тайтл из популярных (первые ~300), кроме уже просмотренных. Адрес /random заменяется адресом тайтла. */
export async function pickRandom(): Promise<string | null> {
  for (const off of [Math.floor(Math.random() * 8) * 36, 0]) {
    const pool = (await api.get<{ items: Item[] }>(`/api/anime/catalog?status=released&status=ongoing&limit=36&offset=${off}`)).items.filter((a) => a.mine?.status !== 'completed');
    if (pool.length) return pool[Math.floor(Math.random() * pool.length)].url;
  }
  return null;
}

export default function Random() {
  const nav = useNavigate();
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    pickRandom()
      .then((url) => { if (!alive) return; if (url) nav('/anime/' + url, { replace: true }); else setError('Не удалось подобрать тайтл'); })
      .catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [nav]);
  return (
    <div className="wrap" style={{ padding: '64px 0', textAlign: 'center' }}>
      {error ? (<><p className="muted">{error}</p><Link to="/catalog" className="btn ghost">В каталог</Link></>) : <p className="muted">Подбираем случайный тайтл…</p>}
    </div>
  );
}
