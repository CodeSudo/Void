import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trimSong } from '../src/domain/userdata.ts';
import { audioSource, hasQualityOptions } from '../src/domain/quality.ts';
import { creditsOf } from '../src/domain/metadata.ts';
import { radioSongs, smartSongs } from '../src/library/discovery.ts';
const song = {
  id: 1,
  downloadUrl: [{ url: 'fixture' }],
  name: 'Test',
  album: { id: 44, name: 'Album' },
  language: 'Hindi',
  year: 2024,
  artists: {
    primary: [{ id: 123, name: 'Singer' }],
    all: [
      { id: 123, name: 'Singer' },
      { id: 422, name: 'Composer', role: 'music' },
    ],
  },
  music: 'Composer, Producer',
};

test('saving a song retains the album, all contributors and navigable IDs without extending its lifetime with history fields', () => {
  const saved = trimSong({ ...song, playedAt: 10 });
  assert.deepEqual(saved.album, { id: '44', name: 'Album' });
  assert.deepEqual(
    saved.contributors.map((x) => x.name),
    ['Singer', 'Composer', 'Producer'],
  );
  assert.equal(saved.contributors[1].id, '422');
  assert.equal(saved.playedAt, undefined);
  assert.deepEqual(trimSong(saved), saved);
  assert.deepEqual(
    creditsOf({ primaryArtists: 'One, Two', primaryArtistsId: '2,4' }).map((x) => x.id),
    ['2', '4'],
  );
});
test('auto uses network and data saver hints and ranks unordered quality lists', () => {
  const song = {
    downloadUrl: ['320kbps', '48kbps', '160kbps', '96kbps'].map((quality) => ({ quality, url: quality })),
  };
  assert.equal(hasQualityOptions(song), true);
  assert.equal(hasQualityOptions({ ...song, source: 'youtube' }), false);
  assert.equal(audioSource(song, 'Premium').quality, '320kbps');
  assert.equal(audioSource(song, 'Auto', { effectiveType: '3g' }).quality, '96kbps');
  assert.equal(audioSource(song, 'Auto', { saveData: true, effectiveType: '4g' }).quality, '48kbps');
  assert.equal(audioSource(song, 'Auto', {}).quality, '160kbps');
  assert.equal(audioSource({ downloadUrl: song.downloadUrl.slice(2) }, '48kbps').quality, '96kbps');
});
test('radio ranks related tracks, removing hidden, duplicate, unplayable and queued items by provider', () => {
  const other = { id: 2, name: 'Unrelated', downloadUrl: [{ url: 'fixture' }] };
  const related = { ...song, id: 3 };
  const skip = { ...song, id: 4 };
  assert.deepEqual(
    radioSongs(song, [other, song, related, skip, related, { ...song, id: 5, downloadUrl: [] }], [skip]),
    [related, other],
  );
  assert.deepEqual(radioSongs(song, [{ ...song, source: 'youtube' }], []).length, 1);
});
test('smart playlists recompute against current sources and match contributors and language', () => {
  const rule = { name: 'Test', artist: 'composer', from: 'all', language: 'hindi', provider: 'saavn' };
  const sources = { liked: [song], recent: [song], playlists: [{ ...song, id: 4, language: 'Tamil' }] };
  assert.deepEqual(smartSongs(rule, sources), [song]);
  assert.deepEqual(smartSongs({ ...rule, from: 'playlists' }, sources), []);
  assert.deepEqual(smartSongs(rule, { ...sources, liked: [], recent: [] }), []);
});
