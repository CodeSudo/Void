import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pauseSources, scheduleSleep } from '../src/player/controls.ts';

function controls() {
  const paused = [];
  return {
    audio: { pause: () => paused.push('audio') },
    alternate: { pause: () => paused.push('alternate') },
    video: { pauseVideo: () => paused.push('video') },
    following: true,
    fromRoom: true,
    detachGuest() {
      this.following = false;
    },
    paused,
  };
}
test('a host pause stops all playback without ending guest sync', () => {
  const state = controls();
  pauseSources(state);
  assert.deepEqual(state.paused, ['audio', 'alternate', 'video']);
  assert.equal(state.following, true);
});
test('sleep uses the latest guest controls even if the timer started before joining', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const state = controls();
  const expiry = { current: () => assert.fail('stale callback') };
  const cancel = scheduleSleep(15, expiry);
  state.fromRoom = false;
  expiry.current = () => pauseSources(state);
  t.mock.timers.tick(15 * 60000);
  assert.equal(state.following, false);
  assert.deepEqual(state.paused, ['audio', 'alternate', 'video']);
  cancel();
});
test('a cancelled timer cannot stop playback', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const state = controls();
  state.following = false;
  state.fromRoom = false;
  const cancel = scheduleSleep(15, { current: () => assert.fail('timer was cleared') });
  cancel();
  t.mock.timers.tick(15 * 60000);
  assert.deepEqual(state.paused, []);
});
