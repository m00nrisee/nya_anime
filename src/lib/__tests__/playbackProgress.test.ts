import { describe, expect, it } from 'vitest';
import { normalizePlayed, playbackResumePoint, updatePlaybackCheckpoint } from '../../../shared/playbackProgress';
import type { PlaybackSample } from '../../../shared/playbackProgress';

const sample = (position: number, played: PlaybackSample['played'], ended = false, duration = 100): PlaybackSample => ({position,played,ended,duration});
describe('playback checkpoints', () => {
  it('merges overlapping and adjacent ranges without double counting', () =>
    expect(normalizePlayed([[20,40],[0,25],[40,60],[70,90]],100)).toEqual([[0,60],[70,90]]));
  it('clamps ranges and rejects invalid ones', () =>
    expect(normalizePlayed([[-5,10],[90,150],[50,20],[0,Infinity],[NaN,2]],100)).toEqual([[0,10],[90,100]]));
  it('saves position and actual watched time', () =>
    expect(updatePlaybackCheckpoint(null,sample(50,[[0,20],[40,50]]))).toEqual({position:50,duration:100,played:[[0,20],[40,50]],covered:30,complete:false}));
  it('does not mark a seek to the end completed', () =>
    expect(updatePlaybackCheckpoint(null,sample(100,[[0,3]],true))?.complete).toBe(false));
  it('does not count repeated viewing twice', () => {
    const a = updatePlaybackCheckpoint(null,sample(40,[[0,40]]));
    expect(updatePlaybackCheckpoint(a,sample(40,[[0,40]]))?.covered).toBe(40);
  });
  it('marks completion after 90 percent of actual playback near the end', () => {
    const a = updatePlaybackCheckpoint(null,sample(45,[[0,45]]));
    expect(updatePlaybackCheckpoint(a,sample(96,[[45,96]]))?.complete).toBe(true);
  });
  it('accepts exactly 90 percent confirmed coverage', () =>
    expect(updatePlaybackCheckpoint(null,sample(100,[[0,89],[99,100]],true))?.complete).toBe(true));
  it('rejects insufficient playback even on ended', () =>
    expect(updatePlaybackCheckpoint(null,sample(100,[[0,89]],true))?.complete).toBe(false));
  it('preserves completion after seeking backward', () => {
    const a = updatePlaybackCheckpoint(null,sample(100,[[0,100]],true));
    expect(updatePlaybackCheckpoint(a,sample(20,[]))?.complete).toBe(true);
  });
  it('does not transfer progress to a differently timed cut', () => {
    const a = updatePlaybackCheckpoint(null,sample(100,[[0,100]],true));
    expect(updatePlaybackCheckpoint(a,sample(10,[[0,10]],false,150))?.complete).toBe(false);
  });
  it('ignores invalid or unknown duration and times', () => {
    const a = updatePlaybackCheckpoint(null,sample(25,[[0,25]]));
    expect(updatePlaybackCheckpoint(a,sample(20,[],false,Infinity))).toBe(a);
    expect(updatePlaybackCheckpoint(a,sample(NaN,[]))).toBe(a);
  });
  it('resumes an unfinished episode and starts completed video over', () => {
    const a = updatePlaybackCheckpoint(null,sample(43,[[0,43]]));
    const b = updatePlaybackCheckpoint(null,sample(100,[[0,100]],true));
    expect(playbackResumePoint(a,100)).toBe(43);
    expect(playbackResumePoint(b,100)).toBe(0);
    expect(playbackResumePoint(a,150)).toBe(0);
    expect(playbackResumePoint(updatePlaybackCheckpoint(null,sample(100,[[0,3]],true)),100)).toBe(0);
  });
});
