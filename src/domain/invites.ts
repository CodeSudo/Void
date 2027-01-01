import { isProvider, isRecord, type Track, type Provider } from './music';
import { sameTrack } from './tracks';

export type SongRef = { source: Provider; id: string; name: string };
export function songRef(song: Track): SongRef {
  return { source: song.source || 'saavn', id: String(song.id), name: song.name.slice(0, 180) };
}
export function validRef(value: unknown): value is SongRef & Record<string, unknown> {
  return (
    isRecord(value) &&
    isProvider(value.source) &&
    typeof value.id === 'string' &&
    /^[a-zA-Z0-9_.:-]{1,128}$/.test(value.id) &&
    typeof value.name === 'string' &&
    !!value.name.trim() &&
    value.name.length <= 180
  );
}
export function songHash(song: Track) {
  const { source, id, name } = songRef(song);
  return '#/song?' + new URLSearchParams({ ref: (source === 'youtube' ? '2.' : '1.') + id, name }).toString();
}
export function parseSong(hash: string) {
  if (!hash.startsWith('#/song?')) return null;
  const ref = Object.fromEntries(new URLSearchParams(hash.slice(7)));
  // Keep links issued before compact recording references were introduced.
  if ('ref' in ref) {
    const match = /^([12])\.(.+)$/.exec(ref.ref);
    if (!match || 'id' in ref || 'source' in ref) return null;
    ref.source = match[1] === '1' ? 'saavn' : 'youtube';
    ref.id = match[2];
  }
  return validRef(ref) ? songRef(ref) : null;
}
export const roomId = (hash: string) => /^#\/room\/([a-zA-Z0-9_-]{16,64})$/.exec(hash)?.[1];

export async function findExact(ref: SongRef, lookup: (ref: SongRef) => Promise<Track[]>) {
  const results = await lookup(ref);
  return results.find((song) => sameTrack(song, ref)) ?? null;
}
