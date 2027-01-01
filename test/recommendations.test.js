import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRecommendations,
  recommendationPolicy,
  snoozeDuration,
  toggleArtist,
  toggleExclusion,
} from '../src/library/recommendations.ts';
import { playlistKey } from '../src/library/folders.ts';

const empty = parseRecommendations(null);
const song = { id: '1', name: 'Example', primaryArtists: 'Sample', artistId: '1' };
const video = { ...song, source: 'youtube', artistId: '', primaryArtists: 'Sample - Topic' };
const playlist = { id: 'a', name: 'Quiet hours', songs: [song] };
const group = { ...playlist, groupId: 'room', songs: [video] };
const artist = { id: '1', name: 'Sample' };

test('artist snoozes cover guest credits and topic channels and respect different artist IDs', () => {
  const prefs = toggleArtist(empty, artist, 0);
  const { recommendable, artistAllowed } = recommendationPolicy(prefs, [], []);
  assert.equal(recommendable(song), false);
  assert.equal(recommendable(video), false);
  assert.equal(recommendable({ ...song, artistId: '2' }), true);
  assert.equal(
    recommendable({ ...song, primaryArtists: 'Other', artistId: '2', artists: { featured: [artist] } }),
    false,
  );
  assert.equal(artistAllowed({ id: 1, name: 'Other display name' }), false);
  assert.equal(artistAllowed({ id: '', name: 'Sampler' }), true);
  assert.equal(artistAllowed({ id: '', name: 'Sámple' }), false);
  assert.deepEqual(toggleArtist(prefs, artist, 1), empty);
});
test('snoozes expire exactly after 30 days and invalid saved rules are ignored', () => {
  const prefs = toggleArtist(empty, artist, 100);
  assert.equal(snoozeDuration, 30 * 86400000);
  assert.deepEqual(parseRecommendations(prefs, snoozeDuration + 99), prefs);
  assert.deepEqual(parseRecommendations(prefs, snoozeDuration + 100), empty);
  assert.deepEqual(
    parseRecommendations({
      artists: [null, { ...artist, until: 'never' }],
      playlists: [{ key: 'a', name: 'bad' }, null],
    }),
    empty,
  );
});
test('exclusions follow live personal and group membership without crossing provider boundaries', () => {
  const entry = { key: playlistKey(playlist), name: playlist.name };
  const prefs = toggleExclusion(empty, entry);
  const { recommendable } = recommendationPolicy(prefs, [playlist, group], []);
  assert.equal(recommendable(song), false);
  assert.equal(recommendable(video), true);
  const updated = recommendationPolicy(prefs, [{ ...playlist, songs: [video] }, group], []);
  assert.equal(updated.recommendable(song), true);
  assert.equal(updated.recommendable(video), false);
  const other = toggleExclusion(empty, { key: playlistKey(group), name: group.name });
  assert.equal(recommendationPolicy(other, [playlist, group], []).recommendable(video), false);
  assert.equal(recommendationPolicy(other, [playlist, group], []).recommendable(song), true);
  assert.equal(recommendationPolicy(empty, [playlist], [video]).recommendable(video), false);
  assert.deepEqual(toggleExclusion(prefs, entry), empty);
  assert.deepEqual(playlist.songs, [song]);
});
