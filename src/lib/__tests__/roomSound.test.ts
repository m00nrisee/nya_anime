import {describe,it,expect} from 'vitest';
import {roomNeedsChime} from '../roomSound';
import type {Room} from '../../../shared/communityPlus';
const room = {closed:false,state:{playing:false},pause:{byMe:true,requested:true}} as Room;
describe('room resume request sound',()=>{
 it('only sounds for the participant owning the pause',()=>{
  expect(roomNeedsChime(room)).toBe(true);
  expect(roomNeedsChime({...room,pause:{...room.pause,byMe:false}})).toBe(false);
  expect(roomNeedsChime({...room,pause:{...room.pause,requested:false}})).toBe(false);
  expect(roomNeedsChime({...room,state:{...room.state,playing:true}})).toBe(false);
  expect(roomNeedsChime({...room,closed:true})).toBe(false);
  expect(roomNeedsChime(null)).toBe(false);
  expect(roomNeedsChime({...room,pause:{...room.pause,byMe:false},waiting:{count:2,byMe:true}})).toBe(true);
  expect(roomNeedsChime({...room,pause:{...room.pause,byMe:false},waiting:{count:2,byMe:false}})).toBe(false);
 });
});
