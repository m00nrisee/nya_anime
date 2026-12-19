import {useLoad} from './ui';
import {api} from '../lib/api';
const format=(seconds:number)=>{const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60);return h+' ч '+m+' мин';};
export function SiteWatchTime(){
 const r=useLoad(()=>api.get<{playedSeconds:number;creditedSeconds:number}>('/api/playback/'+(import.meta.env.DEV?'preview-time':'public-time')),[]);
 if(!r.data)return null;
 return <section className="card pad col" style={{gap:8}}>
  <h2 className="h3">Просмотр на Nya Anime</h2>
  <div className="row" style={{gap:24,flexWrap:'wrap'}}><div className="col" style={{gap:4}}><strong className="h2">{format(r.data.creditedSeconds)}</strong><span className="muted">Зачтённое время, включая OP/ED</span></div><div className="col" style={{gap:4}}><strong className="h2">{format(r.data.playedSeconds)}</strong><span className="muted">Воспроизведено видео</span></div></div>
  <span className="faint" style={{fontSize:12}}>Учитываются и незаконченные серии. Пропущенные целиком филлеры остаются в трекере.</span>
 </section>;
}
