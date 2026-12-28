import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyQueue, queueReducer } from '../src/player/queue.ts';
import { transportActions } from '../src/player/mediaControls.ts';
import { trackKey } from '../src/domain/tracks.ts';
import { readSession, isYear } from '../src/library/listening.ts';

const track = (id, source = 'saavn') => ({id, source, name:'Sample '+id});
const a = track(1);
const b = track(2);
const duplicate = track(1);

test('queue edits preserve the selected occurrence with duplicate IDs', () => {
  const state = {queue: Object.freeze([a, b, duplicate]), qIndex: 2};
  const moved = queueReducer(state, {type:'move',from:2,to:1});
  assert.equal(moved.queue[moved.qIndex], duplicate);
  const removed = queueReducer(moved, {type:'remove',index:0});
  assert.equal(removed.queue[removed.qIndex], duplicate);
  const inserted = queueReducer(removed, {type:'insert',song:a,next:true});
  assert.deepEqual(inserted.queue,[duplicate,a,b]);
  assert.equal(inserted.queue[inserted.qIndex], duplicate);
  assert.equal(queueReducer(state, {type:'remove',index:-1}), state);
});

test('removing the active song selects its successor or falls back to the last song', () => {
  const state = {queue:[a,b,duplicate], qIndex:1};
  const next = queueReducer(state, {type:'remove',index:1});
  assert.equal(next.queue[next.qIndex], duplicate);
  const previous = queueReducer(next,{type:'remove',index:1});
  assert.equal(previous.queue[previous.qIndex], a);
  assert.deepEqual(queueReducer(previous,{type:'remove',index:0}),emptyQueue);
  assert.equal(queueReducer(state, {type:'select',index:3,queue:state.queue}),state);
});

test('provider identity separates lyric cache keys and preview lengths', () => {
  const clip = track(1, 'itunes');
  assert.notEqual(trackKey(a),trackKey(clip));
  assert.equal(trackKey(a),trackKey({id:'1'}));
  const state = queueReducer({queue:[a,clip], qIndex:1}, {type:'preview',song:clip,seconds:30});
  assert.equal(state.queue[0].previewDuration, undefined);
  assert.equal(state.queue[1].previewDuration,30);
});

test('duplicate system play or pause requests never invert playback', () => {
  const commands = [];
  const player = {playing:false, toggle(){ this.playing = !this.playing; commands.push(this.playing); },
    next:()=>commands.push('next'), previous:()=>commands.push('prev')};
  const controls = transportActions(player);
  controls.pause(); controls.play(); controls.play(); controls.pause(); controls.pause();
  controls.nexttrack(); controls.previoustrack();
  assert.deepEqual(commands,[true,false,'next','prev']);
});

test('corrupted session and annual documents are rejected at the persistence boundary', () => {
  const state={writer:'other',queue:[a],qIndex:0};
  assert.equal(readSession({...state,queue:[track(1,'unknown')]},'here'),null);
  assert.equal(readSession({...state,queue:[{...a,downloadUrl:42}]},'here'),null);
  assert.ok(!isYear({year:2026,months:[1]}));
});
