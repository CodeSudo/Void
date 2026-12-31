import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSpotify, bestMatch, MAX_IMPORT } from '../src/library/spotifyPlaylist.ts';
import { BATCH_SIZE, planImport, runImport, SKIP, summary } from '../src/library/importJob.ts';
import { packTracks } from '../src/library/playlistStorage.ts';

const input = (n) => ({ title: 'Track ' + n, artist: 'Artist' });
const list = (n) => ({ name: 'Picks', skipped: 0, songs: Array.from({ length: n }, (_, i) => input(i)) });
const hit = (n, source = 'saavn') => ({
  id: String(n),
  name: input(n).title,
  primaryArtists: 'Artist',
  source,
  ...(source === 'saavn' ? { downloadUrl: [{ url: 'fixture' }] } : {}),
});
const number = (query) => Number(query.split(' ')[1]);
const start = (n, provider = 'auto') => planImport(list(n), provider, 'fixture-playlist');

async function search(job, lookup, stopAfter) {
  const stop = new AbortController();
  const progress = [],
    batches = [];
  const status = await runImport(
    job,
    lookup,
    stop.signal,
    (remaining) => {
      progress.push(remaining);
      if (progress.length === stopAfter) stop.abort();
    },
    async (next, changed) => {
      job = next;
      batches.push(changed.length);
    },
    0,
  );
  return { job, status, progress, batches, ...summary(job) };
}

test('10,000 Spotify rows stay ordered in one list with bounded workers and incremental batches', async () => {
  const rows = list(MAX_IMPORT).songs.map((s) => s.title + ',' + s.artist);
  const lists = parseSpotify('Title,Artist\n' + rows.join('\n'), 'Favorites.csv');
  assert.equal(lists.length, 1);
  assert.equal(lists[0].name, 'Favorites');
  let busy = 0,
    peak = 0;
  const result = await search(planImport(lists[0], 'auto', 'fixture-playlist'), async (source, query) => {
    assert.equal(source, 'saavn');
    peak = Math.max(peak, ++busy);
    await Promise.resolve();
    busy--;
    return [hit(number(query))];
  });
  assert.equal(peak, 3);
  assert.equal(result.status, 'complete');
  assert.equal(result.batches.length, MAX_IMPORT / BATCH_SIZE);
  assert.ok(result.batches.every((n) => n === BATCH_SIZE));
  assert.equal(result.progress.at(-1), 0);
  assert.deepEqual(
    result.selected.map((s) => s.name),
    lists[0].songs.map((s) => s.title),
  );
  assert.throws(() => start(MAX_IMPORT + 1), /10,000/);
});

test('JioSaavn wins on exact playable hits, otherwise YouTube fills gaps in place', async () => {
  const youtube = [];
  const result = await search(start(6), async (source, q) => {
    const n = number(q);
    if (source === 'youtube') {
      youtube.push(n);
      return [n === 4 ? { ...hit(n, source), name: 'Track 4 (Live)' } : hit(n, source)];
    }
    if (n === 1) return [{ ...hit(n), downloadUrl: [] }];
    if (n === 2) return [hit(9)];
    if (n === 3) throw Error('provider offline');
    if (n === 4) return [];
    return n === 5 ? [...Array(6).fill(hit(0)), hit(n)] : [hit(n)];
  });
  assert.deepEqual(youtube.sort(), [1, 2, 3, 4]);
  assert.deepEqual(
    result.selected.map((s) => s.source + s.id),
    ['saavn0', 'youtube1', 'youtube2', 'youtube3', 'saavn5'],
  );
  assert.deepEqual(
    result.job.rows[2].choices.map((s) => s.source),
    ['saavn', 'youtube'],
  );
  assert.deepEqual(result.sources.youtube, { count: 3, indexes: [1, 2, 3] });
  assert.deepEqual(result.sources.saavn, { count: 2, indexes: [0, 5] });
  assert.deepEqual(result.unmatched, [4]);
  assert.equal(result.failed, 0);
});

test('official YouTube labels can match, ambiguous credits and live or remix versions need review', () => {
  const channel = { ...hit(1, 'youtube'), primaryArtists: 'Artist - Topic' };
  assert.equal(bestMatch(input(1), [{ ...channel, name: 'Artist – Track 1 (Official Music Video)' }]), 0);
  assert.equal(bestMatch(input(1), [{ ...channel, name: 'Track 1 [Official Audio]' }]), 0);
  assert.equal(
    bestMatch(input(1), [
      { ...channel, name: 'Track 1 Remix' },
      { ...channel, primaryArtists: 'Another artist' },
    ]),
    -1,
  );
});

test('repeats cost one search and can be restored in order, including duplicate provider IDs', async () => {
  const data = list(3);
  data.songs.splice(2, 0, { title: ' Tráck 0! ', artist: 'ARTIST' });
  let calls = 0;
  const result = await search(planImport(data, 'saavn', 'fixture-playlist'), async (_, q) => {
    calls++;
    const n = number(q);
    return [{ ...hit(n), id: n === 2 ? '0' : String(n) }];
  });
  assert.equal(calls, 3);
  assert.deepEqual(
    result.selected.map((s) => s.id),
    ['0', '1'],
  );
  assert.equal(result.duplicates, 2);
  assert.deepEqual(result.sources.saavn, { count: 2, indexes: [0, 1] });
  result.job.plan.keepRepeats = true;
  assert.deepEqual(summary(result.job).sources.saavn, { count: 4, indexes: [0, 1, 2] });
  assert.deepEqual(
    summary(result.job).selected.map((s) => s.id),
    ['0', '1', '0', '0'],
  );
});

test('pause checkpoints a partial batch, cancels outstanding requests and resumes only missing indexes', async () => {
  const size = BATCH_SIZE + 12;
  const paused = await search(start(size), async (_, q) => [hit(number(q))], BATCH_SIZE + 3);
  assert.equal(paused.status, 'paused');
  assert.deepEqual(paused.batches, [BATCH_SIZE, 3]);
  assert.equal(paused.failed, 0);
  const calls = [];
  const resumed = await search(structuredClone(paused.job), async (_, q) => {
    calls.push(number(q));
    return [hit(number(q))];
  });
  assert.deepEqual(calls, paused.pending);
  assert.equal(resumed.selected.length, size);
  const controller = new AbortController();
  const sources = [];
  const result = await runImport(
    start(1),
    async (source, _, signal) => {
      sources.push(source);
      controller.abort();
      if (!signal.aborted) sources.push('missed abort');
      return [];
    },
    controller.signal,
    assert.fail,
    assert.fail,
  );
  assert.equal(result, 'paused');
  assert.deepEqual(sources, ['saavn']);
});

test('only unresolved rows are retried, even after pausing a retry or changing providers', async () => {
  const first = await search(start(6, 'saavn'), async (_, q) => {
    const n = number(q);
    if (n === 5) throw Error('Unavailable');
    return n < 2 ? [hit(n)] : [hit(7)];
  });
  assert.equal(first.failed, 1);
  first.job.rows[1].selected = SKIP;
  first.job.rows[2].selected = 0;
  const job = { ...first.job, plan: { ...first.job.plan, provider: 'youtube', attempt: 2 } };
  assert.deepEqual(summary(job).pending, [3, 4, 5]);
  const paused = await search(job, async () => [], 1);
  assert.deepEqual(paused.pending, [4, 5]);
  assert.equal(paused.job.rows[3].choices[0].id, '7');
  const calls = [];
  const retried = await search(paused.job, async (source, q) => {
    calls.push([source, number(q)]);
    return [hit(number(q), source)];
  });
  assert.deepEqual(calls, [
    ['youtube', 4],
    ['youtube', 5],
  ]);
  assert.deepEqual(retried.unmatched, [3]);
  assert.deepEqual(
    retried.selected.map((s) => s.id),
    ['0', '7', '4', '5'],
  );
});

test('a full batch of failures pauses the job and does not hammer an offline service', async () => {
  const result = await search(start(100), async () => {
    throw Error('offline');
  });
  assert.equal(result.status, 'offline');
  assert.equal(result.failed, BATCH_SIZE);
  assert.equal(result.pending.length, 100 - BATCH_SIZE);
});

test('playlist parts stay bounded in UTF-8 bytes with escaped and multilingual metadata', () => {
  const songs = Array.from({ length: 401 }, (_, i) => ({ ...hit(i), name: 'संगीत "🎧"'.repeat(180) }));
  const parts = packTracks(songs);
  assert.ok(parts.length > 3);
  assert.ok(parts.every((part) => Buffer.byteLength(part) <= 400 * 1024));
  assert.deepEqual(
    parts.flatMap((part) => JSON.parse(part)),
    songs,
  );
  assert.throws(() => packTracks([{ ...hit(1), name: 'x'.repeat(500000) }]), /too large/);
});
