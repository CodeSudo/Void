import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blendForTwo,
  compatibility,
  fromProfileHash,
  handlePattern,
  handleOf,
  publication,
  readProfile,
  resolvePicks,
} from '../src/social/taste.ts';
import { readActivity, ACTIVE_MS } from '../src/social/storage.ts';
import { trackKey } from '../src/domain/tracks.ts';
import { editedTracks } from '../src/library/playlistTools.ts';
import { markCopies, noteKeys, identifyReplacements } from '../src/library/noteKeys.ts';
import { songCard, statsCard } from '../src/social/cardArt.ts';
import { storedParts } from '../src/library/versions.ts';

const sample = (id, extra = {}) => ({
  id: String(id),
  source: 'saavn',
  name: 'Song ' + id,
  primaryArtists: 'Artist ' + id,
  language: 'Hindi',
  downloadUrl: [{ url: 'private-media' }],
  ...extra,
});
const profile = (uid, songs) =>
  readProfile(uid, { handle: 'user_' + uid, revision: '1', lists: [publication('Featured', songs)] });
const a = sample(1),
  b = sample(2),
  c = sample(3);
const left = profile('a', [a, b]),
  right = profile('b', [a, c]);
test('profile links use normalized, exact usernames without treating other app links as usernames', () => {
  assert.equal(handleOf(' @Someone_42 '), 'someone_42');
  assert.equal(fromProfileHash('#/profile/SOMEONE_42'), 'someone_42');
  for (const bad of ['ab', 'a'.repeat(25), 'abc/123', 'a b', 'a@example.test', 'abc?x']) {
    assert.equal(handlePattern.test(bad), false);
    assert.equal(fromProfileHash('#/profile/' + bad), undefined);
  }
  assert.equal(fromProfileHash('#/song?ref=2.abc'), undefined);
});
test('public profiles discard private fields, URLs, oversized lists and malformed song identities', () => {
  const raw = sample(1, {
    playedAt: 123,
    note: 'private-note',
    image: 'https://private-image',
    primaryArtists: 'Artist, Other',
  });
  const snapshot = publication('List', Array(120).fill(raw));
  assert.equal(snapshot.songs.length, 100);
  assert.equal(snapshot.songs[0].artist, 'Artist');
  assert.doesNotMatch(JSON.stringify(snapshot), /private|playedAt|downloadUrl/);
  const unsafe = { ...snapshot.songs[0], downloadUrl: raw.downloadUrl };
  const parsed = readProfile('id', {
    handle: 'safe',
    avatar: raw.image,
    revision: '1',
    lists: [{ name: 'Name', songs: [unsafe, { ...unsafe, id: '../bad' }] }],
  });
  assert.deepEqual(parsed.lists[0].songs, [snapshot.songs[0]]);
  assert.equal(parsed.avatar, '');
  assert.equal(readProfile('id', { handle: 'bad!' }), null);
});
test('taste comparisons are symmetric, ignore repeat plays and adjust for missing metadata', () => {
  assert.deepEqual(compatibility(left, right), { score: 55, tracks: 1, artists: 1, languages: 1 });
  assert.deepEqual(compatibility(right, left), compatibility(left, right));
  assert.equal(compatibility(left, profile('z', [a, a, b, b])).score, 100);
  assert.equal(compatibility(left, profile('z', [])), null);
  const bare = { ...a, primaryArtists: '', language: '' };
  assert.equal(compatibility(profile('y', [bare]), profile('z', [{ ...bare, source: 'youtube' }])).score, 0);
});
test('Void Blend is daily and identical for both listeners with equal space for unique recordings', () => {
  const p = profile(
    'p',
    Array.from({ length: 45 }, (_, i) => sample(i)),
  );
  const q = profile(
    'q',
    Array.from({ length: 45 }, (_, i) => sample(i + 100)),
  );
  const mix = blendForTwo(p, q, '2027-01-02');
  assert.equal(mix.length, 30);
  assert.equal(mix.filter((s) => Number(s.id) < 100).length, 15);
  assert.deepEqual(mix, blendForTwo(q, p, '2027-01-02'));
  assert.notDeepEqual(mix, blendForTwo(p, q, '2027-01-03'));
  const both = blendForTwo(left, right);
  assert.equal(new Set(both.map(trackKey)).size, 3);
  assert.equal(both.length, 3);
  assert.deepEqual(blendForTwo(p, profile('empty', [])), []);
});
test('opening a public playlist uses local tracks and exact lookups, preserves order and skips failed matches', async () => {
  const refs = publication('Music', [b, c, a, sample(4), sample(5)]).songs;
  const controller = new AbortController();
  const calls = [];
  const load = async (ref) => {
    calls.push(ref.id);
    if (ref.id === '4') throw Error('missing');
    if (ref.id === '3') return a;
    return sample(ref.id);
  };
  const results = await resolvePicks(refs, [a], load, controller.signal);
  assert.deepEqual(
    results.map((s) => s.id),
    ['2', '1', '5'],
  );
  assert.ok(!calls.includes('1'));
  controller.abort();
  assert.deepEqual(await resolvePicks(refs, [a], load, controller.signal), [a]);
});
test('stale and malformed activity disappears after 90 seconds', () => {
  const live = { song: left.lists[0].songs[0], updatedAt: { toMillis: () => 100000 } };
  assert.equal(readActivity(live, 100000 + ACTIVE_MS - 1).song.id, '1');
  assert.equal(readActivity(live, 100000 + ACTIVE_MS), null);
  assert.equal(readActivity({ ...live, song: null }, 100000), null);
  assert.equal(readActivity({ ...live, updatedAt: 'none' }, 100000), null);
});
test('playlist note identities distinguish duplicates and retain the surviving copy after removal', () => {
  const saved = markCopies([a, b, a, { ...a, source: 'youtube' }]);
  const keys = noteKeys(saved);
  assert.equal(new Set(keys).size, 4);
  assert.equal(noteKeys(saved.slice(1))[1], keys[2]);
  assert.deepEqual(noteKeys(markCopies(saved)), keys);
  assert.deepEqual(noteKeys([b, a]), [keys[1], keys[0]]);
});
test('a replacement cannot take a later recording’s existing private note', () => {
  const before = markCopies([a, b, b, c]);
  const keys = noteKeys(before);
  const updates = identifyReplacements(
    before,
    new Map([
      [0, b],
      [2, { ...b, name: 'Refreshed title' }],
    ]),
  );
  const after = editedTracks(before, updates);
  const next = noteKeys(after);
  assert.deepEqual(next.slice(1), keys.slice(1));
  assert.ok(!keys.includes(next[0]));
  assert.equal(after[2].name, 'Refreshed title');
});
test('playlist cleanup counts a chunk once, keeping only the active and referenced versions', () => {
  assert.deepEqual(
    storedParts({
      parts: ['a', 'b'],
      revisions: ['last', 'first'],
      retained: { last: ['a', 'c'], first: ['d', 'c'], expired: ['e'] },
    }),
    ['a', 'b', 'c', 'd'],
  );
});
test('music cards expose only display text and top three songs', () => {
  const print = songCard({ ...a, name: 'Song title', note: 'private' });
  assert.equal(print.title, 'Song title');
  assert.doesNotMatch(JSON.stringify(print), /private/);
  const stats = statsCard('June', {
    plays: 9,
    seconds: 120,
    songs: {
      a: { n: 1, name: 'Low' },
      b: { n: 2, name: 'Two' },
      c: { n: 3, name: 'Three' },
      d: { n: 3, name: 'Three too' },
    },
  });
  assert.equal(stats.title, '2 min');
  assert.deepEqual(stats.ranking, ['Three', 'Three too', 'Two']);
});
