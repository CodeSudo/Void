import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchAudio } from '../src/player/audioEvents.ts';

function fixture() {
  const el = Object.assign(new EventTarget(), {
    src: 'fixture',
    paused: false,
    ended: false,
    currentTime: 12,
    duration: 120,
    getAttribute(name) {
      return this[name];
    },
  });
  const log = [];
  const state = { active: true };
  const stop = watchAudio(el, {
    active: () => state.active,
    progress: (at, length) => log.push([at, length]),
    playing: (on) => log.push(on ? 'playing' : 'paused'),
    buffering: (on) => log.push(on ? 'waiting' : 'ready'),
    ended: () => log.push('ended'),
    failed: () => log.push('error'),
  });
  return {
    el,
    state,
    log,
    stop,
    send: (...events) => events.forEach((name) => el.dispatchEvent(new Event(name))),
  };
}

test('native pauses stop buffering and a delayed pause cannot override a resume', () => {
  const { el, log, send } = fixture();
  send('waiting');
  el.paused = true;
  send('pause', 'waiting', 'playing');
  el.paused = false;
  send('pause', 'playing', 'timeupdate');
  assert.deepEqual(log, ['waiting', 'ready', 'paused', 'ready', 'playing', [12, 120]]);
});
test('events from an inactive, released or ended audio element do not update the next song', () => {
  const { el, state, log, stop, send } = fixture();
  state.active = false;
  send('timeupdate', 'waiting', 'playing', 'error', 'canplay');
  el.paused = true;
  el.ended = true;
  send('ended', 'pause');
  assert.deepEqual(log, []);
  state.active = true;
  send('pause', 'ended');
  el.src = '';
  send('error');
  stop();
  send('timeupdate', 'ended', 'canplay');
  assert.deepEqual(log, ['ended']);
});
test('a failed stream preserves the last good timestamp', () => {
  const { el, log, send } = fixture();
  send('timeupdate');
  el.error = { code: 2 };
  el.currentTime = 0;
  send('error', 'timeupdate');
  assert.deepEqual(log, [[12, 120], 'ready', 'error']);
});
