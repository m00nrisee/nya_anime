import { Link, useNavigate } from 'react-router-dom';
import type { PlatformRecommendations } from '../../shared/platform';
import { signalLabel } from '../lib/platform';
import '../pages/platform.css';
import { api } from '../lib/api';
import { ErrorBox, Poster, Skeleton, useLoad } from './ui';
import './personal.css';
export function PersonalHome() {
  const rec=useLoad(()=>api.get<PlatformRecommendations>('/api/personal/recommendations'),[]);
  const navigate=useNavigate();
  const choices=rec.data?.items??[];
  return <section className="col personal-section">
    <div className="personal-links"><Link className="card personal-wrapped-link" to="/wrapped"><div><span className="muted">Итоги года</span><h2 className="h2">Nya Wrapped</h2><span className="muted">Серии, время и любимые жанры за год</span></div><span className="personal-arrow" aria-hidden="true">→</span></Link><Link className="card personal-wrapped-link" to="/history"><div><span className="muted">Твоя история</span><h2 className="h2">История и статистика</h2><span className="muted">Лента просмотров и любой период</span></div><span className="personal-arrow" aria-hidden="true">→</span></Link></div>
    <div className="row personal-heading"><div><h2 className="h2">{rec.data?.personalized?'Рекомендации для тебя':'Что посмотреть'}</h2><span className="muted">{rec.data?.community?'С учётом твоих оценок, жанров и того, что любят зрители с похожим вкусом':rec.data?.personalized?'С учётом твоих оценок и жанров':'Популярное, которого ещё нет в твоём списке'}</span></div>
      <button className="btn ghost sm" disabled={!choices.length} onClick={()=>navigate('/anime/'+choices[Math.floor(Math.random()*choices.length)].anime.url)}>Случайное аниме</button></div>
    {rec.error?<ErrorBox text={rec.error} retry={rec.reload}/>:null}
    {rec.loading&&!rec.data?<Skeleton h={230} r={20}/>:null}
    {rec.data&&!choices.length?<div className="empty dashed">Новых рекомендаций пока нет. <Link to="/catalog" className="link">Открыть каталог</Link></div>:null}
    <div className="personal-cards">{choices.slice(0,6).map((item)=>{const {anime,reason}=item;const signal=signalLabel(item);return <Link className="card lift personal-rec" key={anime.id} to={'/anime/'+anime.url}>{signal?<span className="chip pl-signal">{signal}</span>:null}<Poster src={anime.poster} alt="" style={{width:'100%',aspectRatio:'2/3',borderRadius:12,objectFit:'cover'}}/><strong className="clamp2">{anime.title}</strong><span className="muted">{[anime.year,anime.rating?anime.rating.toFixed(2):null].filter(Boolean).join(' · ')}</span><small className="personal-reason">{reason}</small></Link>})}</div>
  </section>
}
