import test from 'node:test';
import assert from 'node:assert/strict';
import { lowerSource } from '../src/domain/quality.ts';
import { audioIssue, videoIssue, needsRepair } from '../src/player/playbackIssue.ts';
import { queueReducer } from '../src/player/queue.ts';
import { shuffledQueue, restoreUpcoming } from '../src/player/shuffle.ts';
import { previewChanges } from '../src/offline/changes.ts';

test('user interruption, blocked autoplay and connection loss never mark a recording for repair', () => {
  assert.equal(audioIssue(new DOMException('Pause', 'AbortError'), undefined, true), null);
  assert.equal(audioIssue(new DOMException('Blocked', 'NotAllowedError'), undefined, true), 'blocked');
  assert.equal(audioIssue(null, 2, false), 'offline');
  assert.equal(audioIssue(null, 2, true), 'network');
  assert.equal(videoIssue(100, false), 'offline');
  for (const issue of [null, 'blocked', 'offline', 'network', 'player']) assert.equal(needsRepair(issue), false);
  for (const issue of [
    audioIssue(null, 3, true),
    audioIssue(null, 4, true),
    videoIssue(100, true),
    videoIssue(150, true),
  ])
    assert.equal(needsRepair(issue), true);
});

test('quality recovery only offers another lower bitrate from the same audio track', () => {
  const downloadUrl = Object.freeze([96, 320, 48, 160].map((n) => ({ url: 'source-' + n, quality: n + 'kbps' })));
  const track = { downloadUrl };
  assert.equal(lowerSource(track, 'source-320').url, 'source-160');
  assert.equal(lowerSource(track, 'source-160').url, 'source-96');
  assert.equal(lowerSource(track, 'source-48'), undefined);
  assert.equal(lowerSource(track, 'not-a-source'), undefined);
  assert.equal(lowerSource({ ...track, source: 'youtube' }, 'source-320'), undefined);
});

test('shuffle, restore and deep queue moves keep the current occurrence in a 10,000-song list', () => {
  const all = Object.freeze(Array.from({ length: 10000 }, (_, i) => ({ id: i % 2500, name: 'Song ' + i })));
  const current = 7801;
  const plan = shuffledQueue(all, current, () => 0.37);
  assert.deepEqual(plan.queue.slice(0, current + 1), all.slice(0, current + 1));
  assert.equal(new Set(plan.queue).size, 10000);
  assert.deepEqual(restoreUpcoming(plan, current), all);
  const moved = queueReducer({ queue: plan.queue, qIndex: current }, { type: 'move', from: current, to: 9999 });
  const trimmed = queueReducer(moved, { type: 'remove', index: 0 });
  assert.equal(trimmed.qIndex, 9998);
  assert.equal(trimmed.queue[trimmed.qIndex], all[current]);
});

test('replaying a deep offline removal after acknowledgement keeps earlier copies and other providers', () => {
  const tracks = Array.from({ length: 10000 }, (_, i) => ({ id: i % 5000, name: 'Song ' + i }));
  const mirror = { ...tracks[9999], source: 'youtube' };
  const base = { liked: [], followed: [], playlists: [{ id: 'mix', songs: tracks }] };
  const edits = [
    { change: { kind: 'remove', id: 'mix', track: tracks[9999], index: 9999, occurrences: 2 } },
    { change: { kind: 'add', id: 'mix', songs: [mirror] } },
  ];
  const saved = previewChanges(base, edits);
  assert.equal(saved.playlists[0].songs[4999], tracks[4999]);
  assert.equal(saved.playlists[0].songs.at(-1), mirror);
  assert.deepEqual(previewChanges(saved, edits), saved);
});
