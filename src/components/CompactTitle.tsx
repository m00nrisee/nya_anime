import {useEffect,useRef,useState} from 'react';
export function useCompactTitle(value:string){
 const ref=useRef<HTMLElement|null>(null),[expanded,setExpanded]=useState(false),[overflow,setOverflow]=useState(false);
 useEffect(()=>{setExpanded(false);},[value]);
 useEffect(()=>{
  const el=ref.current;if(!el||expanded)return;
  const measure=()=>setOverflow(el.scrollHeight>el.clientHeight+12);
  measure();const observer=new ResizeObserver(measure);observer.observe(el);
  document.fonts?.ready.then(measure).catch(()=>{});
  return()=>observer.disconnect();
 },[value,expanded]);
 return {ref,expanded,overflow,toggle:()=>setExpanded(x=>!x)};
}
export function CompactTitle({title,className='t-title'}:{title:string;className?:string}){
 const {ref,expanded,overflow,toggle}=useCompactTitle(title);
 return <div className="compact-title-wrap"><h1 ref={el=>{ref.current=el;}} className={className+' compact-title'+(expanded?' expanded':'')} style={{fontSize:title.length>100?'clamp(20px,3vw,27px)':title.length>55?'clamp(22px,3.5vw,32px)':'clamp(26px,4vw,38px)'}}>{title}</h1>{overflow||expanded?<button type="button" className="compact-title-more link" aria-expanded={expanded} onClick={toggle}>{expanded?'Свернуть':'Ещё'}</button>:null}</div>;
}
