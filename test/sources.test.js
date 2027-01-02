import test from 'node:test';
import assert from 'node:assert/strict';
import { providers, trackList } from '../src/domain/music.ts';
import { loadResume } from '../src/domain/userdata.ts';
import { readSession } from '../src/library/listening.ts';
import { isRule } from '../src/library/discovery.ts';
import { distinctPlays, previousPlays } from '../src/library/playHistory.ts';
import { withoutOccurrence } from '../src/library/library.ts';
import { audioSource } from '../src/domain/quality.ts';
import { parseSong } from '../src/domain/invites.ts';

const a = { id: '1', name: 'Audio', source: 'saavn', downloadUrl: [{ url: 'fixture' }] };
const b = { id: '1', name: 'Video', source: 'youtube' };
const unsupported = { ...a, source: 'retired' };
const queue = [unsupported, a, b, unsupported, a];

test('the catalog, library, song links and smart rules use the same two sources', () => {
  assert.deepEqual(providers, ['saavn', 'youtube']);
  assert.deepEqual(trackList(queue), [a, b, a]);
  assert.deepEqual(distinctPlays(previousPlays(trackList(queue))), [a, b]);
  assert.equal(audioSource(unsupported, 'Premium'), undefined);
  assert.equal(parseSong('#/song?source=retired&id=1&name=Test'), null);
  assert.equal(isRule({ name: 'Old', provider: 'retired', from: 'liked', language: '', artist: '' }), false);
});
test('mixed queues keep the selected occurrence and never carry a retired position to a different song', () => {
  const saved = { queue, v: 1, qIndex: 4, position: 23, writer: 'old' };
  const local = () => loadResume('test', { getItem: () => JSON.stringify(saved) });
  assert.equal(local().qIndex, 2);
  assert.equal(local().position, 23);
  assert.deepEqual(local().queue, [a, b, a]);
  assert.equal(readSession(saved, 'device').qIndex, 2);
  saved.qIndex = 0;
  assert.equal(local().position, 0);
  assert.equal(readSession(saved, 'device'), null);
  saved.queue = [unsupported];
  assert.equal(local(), null);
});
test('playlist removal maps visible duplicate occurrences to the underlying document', () => {
  assert.deepEqual(withoutOccurrence(queue, 2, a), [unsupported, a, b, unsupported]);
  assert.deepEqual(withoutOccurrence(queue, 0, a), [unsupported, b, unsupported, a]);
  assert.equal(withoutOccurrence(queue, 1, a), null);
});
