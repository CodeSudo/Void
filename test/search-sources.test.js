import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogGroups, groupRecordings, recording } from '../src/catalog/versions.ts';
import { blankFilters, parsePrompt, matchesFilters, mixQuery } from '../src/catalog/mixFilters.ts';
import { catalogList } from '../src/catalog/catalog.ts';
import { searchSources } from '../src/catalog/searchSources.ts';

const song = {
  id: 'a',
  name: 'Window',
  primaryArtists: 'Sample',
  language: 'hindi',
  year: '1997',
  downloadUrl: [{ url: 'fixture' }],
  album: { name: 'Seasons' },
  artists: {
    all: [
      { name: 'Sample', role: 'singer' },
      { name: 'Second', role: 'music' },
    ],
  },
};
const video = { id: 'a', name: 'Window (Official Video)', source: 'youtube', primaryArtists: 'Sample - Topic' };
const config = {
  API_BASE: 'https://example.invalid',
  APIs: { saavn: { name: 'JioSaavn' }, youtube: { name: 'YouTube', search: async () => [video] } },
};

test('same recording keeps both providers and versions in a stable playable order', () => {
  const live = { ...song, name: 'Window (Live)', id: 'b' };
  const other = { ...song, id: 'other', primaryArtists: 'Different' };
  const tamil = { ...song, id: 'language', language: 'tamil' };
  const noArtist = { id: 'missing', name: song.name };
  assert.deepEqual(groupRecordings([video, live, song, song, other, tamil, noArtist]), [
    [song, video, live],
    [other],
    [tamil],
    [noArtist],
  ]);
  const blocked = { ...song, downloadUrl: [] };
  assert.deepEqual(groupRecordings([blocked, video]), [[video, blocked]]);
});
test('recording suffixes are recognized without treating a title as a version', () => {
  for (const [name, version] of [
    ['Window [Acoustic] (Official Audio)', 'Unplugged'],
    ['Window - DJ Remix', 'Remix'],
    ['Window (Karaoke)', 'Instrumental'],
    ['Window Live', 'Live'],
    ['Window (Cover)', 'Cover'],
  ])
    assert.deepEqual(recording(name), { name: 'Window', version });
  assert.deepEqual(recording('Live Forever'), { name: 'Live Forever', version: 'Original' });
});
test('a description becomes editable fields with exact decade boundaries and remix exclusion', () => {
  const f = parsePrompt('90s Hindi romantic songs by Kumar Sanu without remixes');
  assert.deepEqual(f, {
    ...blankFilters,
    decade: '1990',
    language: 'hindi',
    mood: 'Romantic',
    singer: 'Kumar Sanu',
    version: 'Without remixes',
  });
  assert.equal(mixQuery(f, ''), 'Kumar Sanu Romantic');
  const other = parsePrompt(
    '1990s Hindi songs sung by Sample composed by Second from the movie Seasons without remixes',
  );
  assert.equal(matchesFilters(song, other), true);
  for (const edits of [
    { language: 'Tamil' },
    { year: 2000 },
    { year: 1989 },
    { year: null },
    { name: 'Window (DJ Remix)' },
    { album: null },
  ])
    assert.equal(matchesFilters({ ...song, ...edits }, other), false);
  assert.equal(matchesFilters({ ...song, year: 1990 }, other), true);
  assert.equal(matchesFilters({ ...song, year: 1999 }, other), true);
  assert.equal(matchesFilters(video, other), false);
  assert.equal(matchesFilters(song, { ...other, composer: 'Sample' }), false);
  assert.equal(matchesFilters(song, { ...other, singer: 'Second' }), false);
  assert.equal(matchesFilters({ ...song, singers: 'सुमन' }, { ...blankFilters, singer: 'सुमन' }), true);
});
test('combined search keeps sections, prioritizes JioSaavn and identifies incomplete requests', async (t) => {
  const album = { id: 1, name: 'Seasons' };
  const partial = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.includes('/artists?')) throw Error('offline');
    return Response.json({
      data: { results: url.includes('/songs?') ? [song] : url.includes('/albums?') ? [album] : [] },
    });
  });
  const result = await searchSources('all', 'Window', new AbortController().signal, config, undefined, (r) =>
    partial.push(r),
  );
  assert.deepEqual(result, {
    songs: [song, video],
    albums: [album],
    playlists: [],
    missing: ['saavn:artists'],
  });
  assert.deepEqual(partial[0].songs, [video]);
});
test('outages preserve the remaining provider and never present total failure as empty results', async (t) => {
  const signal = new AbortController().signal;
  t.mock.method(globalThis, 'fetch', async () => {
    throw Error('offline');
  });
  assert.deepEqual(await searchSources('all', 'Window', signal, config), {
    songs: [video],
    missing: ['saavn'],
  });
  const down = {
    ...config,
    APIs: {
      ...config.APIs,
      youtube: {
        name: 'YouTube',
        search: async () => {
          throw Error('offline');
        },
      },
    },
  };
  await assert.rejects(searchSources('all', 'Window', signal, down));
});
test('mix builder checks credits after retrieving relevant mood playlists and honors the chosen source', async (t) => {
  const requested = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requested.push(url);
    if (url.includes('/search/playlists'))
      return Response.json({
        data: {
          results: [
            { id: 'wrong', name: 'Dance' },
            { id: 'right', name: 'Love songs' },
          ],
        },
      });
    if (url.includes('/playlists?id=right'))
      return Response.json({ data: { songs: [song, { ...song, id: 'b', year: 2000 }] } });
    return Response.json({ data: { results: [{ ...song, id: 'c', name: 'Window - Remix' }] } });
  });
  const f = parsePrompt('90s Hindi romantic songs by Sample without remixes');
  const signal = new AbortController().signal;
  const result = await searchSources('saavn', '', signal, config, f);
  assert.deepEqual(result.songs, [song]);
  assert.equal(requested.length, 3);
  assert.deepEqual((await searchSources('youtube', '', signal, config, f)).songs, []);
  assert.equal(requested.length, 3);
});

test('dual-role credits and dotted initials work without treating a music label as a composer', () => {
  const both = {
    ...song,
    primaryArtists: 'A. R. Sample',
    artists: {
      all: [
        { name: 'A. R. Sample', role: 'singer' },
        { name: 'A. R. Sample', role: 'music' },
        { name: 'Test label', role: 'music label' },
      ],
    },
  };
  const filters = { ...blankFilters, singer: 'AR Sample', composer: 'AR Sample' };
  assert.ok(matchesFilters(both, filters));
  assert.ok(!matchesFilters(both, { ...filters, composer: 'Test label' }));
});
test('remix exclusions recognize stacked suffixes, movie tags and lo-fi versions', () => {
  const f = { ...blankFilters, version: 'Without remixes' };
  for (const name of ['Window (Remix) (From "Sample")', 'Window - Lo-Fi', 'Window (Remix) [Live]']) {
    assert.equal(matchesFilters({ ...song, name }, f), false);
  }
});

test('one catalog interleaves both rankings and collapses playable mirrors without dropping distinct versions', async (t) => {
  const second = { ...song, id: 'b', name: 'Second' };
  const cut = { ...video, id: 'live', name: 'Window (Live)' };
  const other = { ...video, id: 'solo', name: 'Other' };
  t.mock.method(globalThis, 'fetch', async (url) =>
    Response.json({ data: { results: url.includes('/songs?') ? [song, second] : [] } }),
  );
  const data = await searchSources('all', 'Window', new AbortController().signal, {
    ...config,
    APIs: { ...config.APIs, youtube: { search: async () => [other, video, cut] } },
  });
  assert.deepEqual(data.songs, [song, other, second, video, cut]);
  assert.deepEqual(catalogGroups(data.songs), [[song, cut], [other], [second]]);
  assert.deepEqual(catalogGroups([{ ...song, downloadUrl: [] }, video]), [[video]]);
  assert.equal(
    catalogGroups([
      { ...song, duration: 170 },
      { ...video, duration: 205 },
    ])[0].length,
    2,
  );
});

test('an original outranks a remix and a hidden mirror cannot hide another cut', () => {
  const remix = { ...song, id: 'remix', name: 'Window (Remix)' };
  assert.deepEqual(catalogGroups([remix, video]), [[video, remix]]);
  const original = { ...song, duration: 170 };
  const hidden = { ...video, duration: 173 };
  const longer = { ...song, id: 'longer', duration: 176, downloadUrl: [] };
  assert.deepEqual(catalogGroups([original, hidden, longer]), [[original, longer]]);
});

test('broken catalog rows are isolated and invalid sections remain retryable', async (t) => {
  const valid = { id: 'example', name: 'Example' };
  assert.deepEqual(catalogList({ wrong: true }), []);
  assert.deepEqual(
    catalogList([
      null,
      {},
      { name: '  ', id: 'invalid' },
      { ...valid, language: {}, year: [], image: false, contributors: 'invalid' },
    ]),
    [valid],
  );
  t.mock.method(globalThis, 'fetch', async (url) =>
    Response.json({ data: { results: url.includes('/artists?') ? [{}] : [valid, null] } }),
  );
  const result = await searchSources('all', 'Window', new AbortController().signal, config);
  assert.deepEqual(result.songs, [valid, video]);
  assert.deepEqual(result.albums, [valid]);
  assert.deepEqual(result.missing, ['saavn:artists']);
});
