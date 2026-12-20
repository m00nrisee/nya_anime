import { useEffect, useRef, useState } from 'react';
import type { Room } from '../../shared/communityPlus';

/** One short, original chime; no external audio or additional network requests. */
export function playRoomChime(ctx: AudioContext) {
  const start = ctx.currentTime + .02;
  for (const [i, hz] of [660, 880, 1047].entries()) {
    const oscillator = ctx.createOscillator(), gain = ctx.createGain();
    const at = start + i * .14;
    oscillator.type = 'sine'; oscillator.frequency.value = hz;
    gain.gain.setValueAtTime(.001, at);
    gain.gain.exponentialRampToValueAtTime(.12, at + .025);
    gain.gain.exponentialRampToValueAtTime(.001, at + .19);
    oscillator.connect(gain); gain.connect(ctx.destination);
    oscillator.start(at); oscillator.stop(at + .20);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }
}

export function roomNeedsChime(room: Room | null | undefined) {
  return !!room && !room.closed && !room.state.playing && (room.pause.byMe || !!room.waiting?.byMe) && room.pause.requested;
}

export function useRoomSound(code: string | null, room: Room | null | undefined) {
  const [enabled, setEnabled] = useState(true), [ready, setReady] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const pending = useRef(false), wasRequested = useRef(false);
  const active = roomNeedsChime(room) && room?.code === code;
  const current = useRef({ enabled, active }); current.current = { enabled, active };

  function flush() {
    if (!current.current.enabled || !current.current.active) { pending.current = false; return; }
    if (!pending.current || audio.current?.state !== 'running') return;
    pending.current = false;
    try { playRoomChime(audio.current); } catch { /* visual notification remains available */ }
  }
  function unlock() {
    if (!code || !current.current.enabled || typeof AudioContext === 'undefined') return;
    try {
      const ctx = audio.current ?? (audio.current = new AudioContext());
      if (ctx.state === 'running') { setReady(true); flush(); return; }
      void ctx.resume().then(() => {
        if (audio.current !== ctx) return;
        setReady(ctx.state === 'running'); flush();
      }).catch(() => {});
    } catch { /* audio may be blocked by browser policy */ }
  }
  useEffect(() => {
    setReady(false); wasRequested.current = false; pending.current = false;
    if (!code) return;
    // Browser autoplay policy: initialize/resume on a real interaction in the parent page.
    const gesture=(e:Event)=>{if(e.target instanceof Element&&e.target.closest('[data-room-sound]'))return;unlock();};
    window.addEventListener('pointerdown', gesture, true);
    window.addEventListener('keydown', gesture, true);
    return () => {
      window.removeEventListener('pointerdown', gesture, true);
      window.removeEventListener('keydown', gesture, true);
      const ctx = audio.current; audio.current = null;
      if (ctx) void ctx.close().catch(() => {});
    };
  }, [code]);
  useEffect(() => {
    if (active && !wasRequested.current && enabled) {
      pending.current = true; flush();
      if (pending.current && navigator.userActivation?.hasBeenActive) unlock();
    }
    if (!active) pending.current = false;
    wasRequested.current = !!active;
  }, [active, enabled]);

  function toggle() {
    if (!enabled) {
      current.current.enabled = true; setEnabled(true); unlock();
    } else if (!ready || audio.current?.state !== 'running') {
      unlock();
    } else {
      pending.current = false; current.current.enabled = false; setEnabled(false);
    }
  }
  return { enabled, ready, toggle };
}
