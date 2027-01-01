import { type Provider, type Track, isTrack } from '../domain/music';
import { trackKey } from '../domain/tracks';
import { bestMatch, importKey, MAX_IMPORT, playable, type ImportList } from './spotifyPlaylist';

export interface Match {
  choices: Track[];
  selected: number;
  failed: boolean;
  attempt: number;
}

export type ImportSource = Provider | 'auto';

export interface ImportPlan extends ImportList {
  id: string;
  provider: ImportSource;
  order: number[];
  keepRepeats: boolean;
  attempt: number;
}
export interface ImportJob {
  plan: ImportPlan;
  rows: (Match | undefined)[];
}

export const UNMATCHED = -1;
export const SKIP = -2;
export const BATCH_SIZE = 25;
const WORKERS = 3;

// Search each title/artist pair once. The original sequence lets people keep intentional repeats.
export function planImport(list: ImportList, provider: ImportSource, id: string): ImportJob {
  if (list.songs.length > MAX_IMPORT) throw Error('Choose a playlist with up to 10,000 songs.');
  const keys = new Map<string, number>();
  const songs: ImportList['songs'] = [];
  const order = list.songs.map((song) => {
    const key = importKey(song);
    const index = keys.get(key);
    if (index !== undefined) return index;
    keys.set(key, songs.length);
    return songs.push(song) - 1;
  });
  return {
    plan: { ...list, id, songs, order, provider, keepRepeats: false, attempt: 1 },
    rows: Array(songs.length).fill(undefined),
  };
}

export function summary({ plan, rows }: ImportJob) {
  const unmatched: number[] = [];
  const pending: number[] = [];
  const selected: Track[] = [];
  const sources: Record<Provider, { count: number; indexes: number[] }> = {
    saavn: { count: 0, indexes: [] },
    youtube: { count: 0, indexes: [] },
  };
  const reviewed = new Set<number>();
  const seen = new Set<string>();
  let failed = 0,
    duplicates = 0;
  rows.forEach((row, i) => {
    if (!row || (row.selected === UNMATCHED && row.attempt < plan.attempt)) pending.push(i);
    if (row?.selected === UNMATCHED) {
      unmatched.push(i);
      if (row.failed) failed++;
    }
  });
  for (const i of plan.order) {
    const row = rows[i];
    const track = row?.choices[row.selected];
    if (!track) continue;
    const key = trackKey(track);
    if (seen.has(key)) {
      duplicates++;
      if (!plan.keepRepeats) continue;
    }
    seen.add(key);
    selected.push(track);
    const source = sources[track.source ?? 'saavn'];
    source.count++;
    if (!reviewed.has(i)) source.indexes.push(i);
    reviewed.add(i);
  }
  return { unmatched, pending, selected, failed, duplicates, sources };
}

type Search = (source: Provider, query: string, signal: AbortSignal) => Promise<Track[]>;

export async function candidates(source: Provider, query: string, search: Search, signal: AbortSignal) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, 12_000);
  signal.addEventListener('abort', stop, { once: true });
  try {
    // The YouTube metadata service accepts at most 200 characters per query.
    const results = await search(source, source === 'youtube' ? query.slice(0, 200) : query, controller.signal);
    if (controller.signal.aborted) throw Error('Search cancelled');
    return results.filter((s) => isTrack(s) && playable(s));
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

async function lookup(plan: ImportPlan, i: number, search: Search, signal: AbortSignal): Promise<Match> {
  const song = plan.songs[i];
  const sources: Provider[] = plan.provider === 'auto' ? ['saavn', 'youtube'] : [plan.provider];
  const choices: Track[] = [];
  let failed = false;
  for (const source of sources) {
    if (signal.aborted) break;
    try {
      const results = await candidates(source, song.title + ' ' + song.artist, search, signal);
      const exact = bestMatch(song, results);
      // Keep alternatives from both catalogs and include an exact hit even beyond the first page.
      const visible = results.slice(0, 5);
      if (exact >= visible.length) visible[visible.length - 1] = results[exact];
      const offset = choices.length;
      choices.push(...visible);
      if (exact >= 0)
        return {
          choices,
          selected: offset + Math.min(exact, visible.length - 1),
          failed: false,
          attempt: plan.attempt,
        };
    } catch {
      failed = true;
    }
  }
  return { choices, selected: UNMATCHED, failed, attempt: plan.attempt };
}

// A checkpoint contains only completed rows. A pause can interrupt an in-flight batch
// without turning aborted requests into failures or advancing the resume position.
export async function runImport(
  job: ImportJob,
  search: Search,
  signal: AbortSignal,
  progress: (remaining: number) => void,
  checkpoint: (job: ImportJob, changed: number[]) => Promise<void>,
  delayMs = 350,
) {
  const { pending } = summary(job);
  const rows = job.rows.slice();
  let remaining = pending.length;
  for (let start = 0; start < pending.length && !signal.aborted; start += BATCH_SIZE) {
    const batch = pending.slice(start, start + BATCH_SIZE);
    const changed: number[] = [];
    let cursor = 0;
    async function worker() {
      while (!signal.aborted && cursor < batch.length) {
        const i = batch[cursor++];
        const row = await lookup(job.plan, i, search, signal);
        if (signal.aborted) return;
        const old = rows[i];
        // A failed retry shouldn't erase alternatives a listener could still select.
        if (!row.choices.length && old) row.choices = old.choices;
        rows[i] = row;
        changed.push(i);
        progress(--remaining);
      }
    }
    await Promise.all(Array.from({ length: WORKERS }, worker));
    if (changed.length) await checkpoint({ plan: job.plan, rows: rows.slice() }, changed);
    if (signal.aborted || !remaining) break;
    if (changed.every((i) => rows[i]?.failed)) return 'offline';
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return signal.aborted ? 'paused' : 'complete';
}
