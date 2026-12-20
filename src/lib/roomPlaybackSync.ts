import type {KodikEvent} from './kodikMessages';
import type {KodikSession} from './kodikSession';

/** The documented iframe protocol has no reliable "user vs ad/buffering pause" flag.
 * Raw playback events are observations, not commands to the room. */
export type ContentEvidence = {duration:number|null; last:{position:number;at:number}|null; stable:boolean};
export const initialContentEvidence=(knownDuration?:number):ContentEvidence=>({duration:typeof knownDuration==='number'&&Number.isFinite(knownDuration)&&knownDuration>0?knownDuration:null,last:null,stable:false});

/** Require fresh consecutive content ticks before correcting drift after an interruption.
 * A different duration is not treated as the known episode until the original duration returns.
 * This is a conservative heuristic, not ad detection. */
export function observeRoomContent(old:ContentEvidence,event:KodikEvent,s:KodikSession,at:number):ContentEvidence {
 const reset=()=>({...old,last:null,stable:false});
 if(!s.confirmed||s.duration===null||!s.playing||s.endedEvent)return reset();
 if(['pause','play','started','episode','duration','seek','ended'].includes(event.type))return reset();
 if(event.type!=='time')return old;
 if(old.duration!==null&&Math.abs(old.duration-s.duration)>1)return reset();
 const point=event.seconds;
 if(!Number.isFinite(point)||point<0||point>s.duration+1)return reset();
 const last={position:point,at};
 const elapsed=old.last?(at-old.last.at)/1000:0;
 const advance=old.last?point-old.last.position:0;
 const stable=!!old.last&&elapsed>=.4&&elapsed<=3.2&&advance>0&&advance<=elapsed+1.1;
 return {duration:old.duration??(stable?s.duration:null),last,stable};
}

export function roomContentReady(e:ContentEvidence,at:number){
 return e.stable&&e.last!==null&&at-e.last.at<=3200&&at>=e.last.at;
}

/** Only a transition of the shared state can request autoplay; an unclassified
 * local pause while the room continues must not cause repeated play/seek calls. */
export function roomTransport(previousPlaying:boolean|undefined,playing:boolean,localPlaying:boolean,ready:boolean):'play'|'pause'|null {
 if(playing)return previousPlaying!==true&&!localPlaying?'play':null;
 return previousPlaying!==false&&localPlaying&&ready?'pause':null;
}

/** Do not interpret a terminal event from a different/unknown montage as a room episode ending. */
export function roomContentMatches(e:ContentEvidence,s:KodikSession){
 return s.confirmed&&e.duration!==null&&s.duration!==null&&Math.abs(e.duration-s.duration)<=1;
}
