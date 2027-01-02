import assert from 'node:assert/strict';
import test from 'node:test';
import { createProviders, resolveRecording } from '../src/catalog/providers.ts';
import { fetchResults, CatalogError } from '../src/catalog/catalog.ts';
import { searchSources } from '../src/catalog/searchSources.ts';
import { runImport, planImport, summary } from '../src/library/importJob.ts';

const catalogs = createProviders('https://catalog.invalid', 'https://extra.invalid/');
const ref = { id: '1', source: 'saavn', name: 'North' };
const playable = { ...ref, downloadUrl: [{ url: 'fixture' }] };
const reply = (data) => Response.json({ data });

test('exact lookups support single, list and nested responses and reject false matches', async (t) => {
  let body;
  const mock = t.mock.method(globalThis, 'fetch', async () => reply(body));
  for (const shape of [playable, [playable], { songs: [{ ...playable, id: '2' }, playable] }]) {
    body = shape;
    assert.equal((await resolveRecording(catalogs, ref)).id, '1');
  }
  assert.equal(mock.mock.callCount(), 3);
  body = { results: [{ ...playable, id: '2' }, { ...playable, source: 'youtube' }, ref] };
  assert.equal(await resolveRecording(catalogs, ref), null);
  assert.equal(mock.mock.callCount(), 5);
});
test('a cancelled exact lookup does not launch a second search', async (t) => {
  const controller = new AbortController();
  const mock = t.mock.method(globalThis, 'fetch', async (_, { signal }) => {
    controller.abort();
    assert.equal(signal.aborted, true);
    return reply(playable);
  });
  await assert.rejects(resolveRecording(catalogs, ref, controller.signal), { name: 'AbortError' });
  assert.equal(mock.mock.callCount(), 1);
});
test('a hung response body times out without cancelling the caller', async (t) => {
  const controller = new AbortController();
  t.mock.method(globalThis, 'fetch', async (_, { signal }) => ({
    ok: true,
    json: () =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })),
  }));
  await assert.rejects(
    fetchResults('fixture', controller.signal, 10),
    (e) => e instanceof CatalogError && e.reason === 'timeout',
  );
  assert.equal(controller.signal.aborted, false);
});
test('malformed sections, absent catalogs and empty collections have distinct outcomes', async (t) => {
  const one = createProviders('base', '');
  const mock = t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.includes('/search/')) return reply({ results: [] });
    if (url.includes('id=empty')) return reply({ songs: [] });
    if (url.includes('id=bad')) return reply({ songs: [{ id: 4 }] });
    return new Response('', { status: 500 });
  });
  const result = await searchSources('all', 'North', new AbortController().signal, one);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.songs, []);
  assert.equal(mock.mock.callCount(), 4);
  assert.deepEqual(await one.saavn.collection('albums', 'empty'), []);
  await assert.rejects(one.saavn.collection('albums', 'bad'), { reason: 'invalid' });
  await assert.rejects(one.saavn.collection('albums', 'outage'), { reason: 'unavailable' });
});
test('imports use the second provider when a primary result is invalid and keep original order', async (t) => {
  const song = { title: 'North', artist: 'Sample' };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(url);
    if (url.includes('extra.invalid'))
      return Response.json([{ videoId: '1', title: 'North', channelName: 'Sample' }]);
    return reply({
      results: url.includes('North')
        ? [{ name: 'No ID' }]
        : [{ ...playable, name: 'South', primaryArtists: 'Sample' }],
    });
  });
  let job = planImport(
    { name: 'Directions', songs: [song, { ...song, title: 'South' }, song], skipped: 0 },
    'auto',
    'directions',
  );
  job.plan.keepRepeats = true;
  const outcome = await runImport(
    job,
    (provider, term, signal) => catalogs[provider].search(term, signal),
    new AbortController().signal,
    () => {},
    async (next) => {
      job = next;
    },
    0,
  );
  assert.equal(outcome, 'complete');
  assert.deepEqual(
    summary(job).selected.map((s) => s.source),
    ['youtube', 'saavn', 'youtube'],
  );
  assert.equal(calls.length, 3);
  assert.ok(calls.includes('https://extra.invalid/api/stream?query=North%20Sample'));
});
