import type { TalkPage } from '../../shared/communityPlus';
import { fmtTimecode } from '../../shared/communityPlus';
import { api } from '../lib/api';
import { seekTo } from '../lib/seek';
import { I, useLoad } from './ui';

/** Обсуждаемые моменты: время, которое чаще всего упоминают в комментариях к серии. Клик — открыть плеер на этом месте. */
export function EpisodeMoments({ animeId, episode }: { animeId: number; episode: number }) {
  const r = useLoad(() => api.get<TalkPage>(`/api/anime/${animeId}/talk?episode=${episode}`), [animeId, episode]);
  const talk = r.data?.talk ?? [];
  if (!talk.length) return null;
  return (
    <div className="moments">
      <div className="moments-head"><b>Обсуждаемые моменты</b></div>
      <div className="moments-list">
        {talk.map((m) => (
          <button key={m.sec} className="moment" onClick={() => seekTo(episode, m.sec)} title={`Обсуждают в комментариях — открыть плеер на ${fmtTimecode(m.sec)}`}>
            <I.chat size={12} />{fmtTimecode(m.sec)}<span className="faint">×{m.n}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
