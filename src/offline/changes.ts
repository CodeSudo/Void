import { changeAlbum, type SavedAlbum } from '../library/albums';
import type { Artist, Playlist, Track } from '../domain/music';
import { sameTrack, trackKey } from '../domain/tracks';

export interface LibraryCopy {
  liked: Track[];
  albums?: SavedAlbum[];
  playlists: Playlist[];
  followed: Artist[];
}
export type Change =
  | { kind: 'album'; album: SavedAlbum; saved: boolean }
  | { kind: 'like'; track: Track; liked: boolean }
  | { kind: 'create'; id: string; name: string; songs: Track[] }
  | { kind: 'add'; id: string; songs: Track[] }
  | { kind: 'remove'; id: string; track: Track; index: number; occurrences: number };
export type Pending = { key: number; uid: string; change: Change };

export function newTracks(existing: Track[], songs: Track[]) {
  const seen = new Set(existing.map(trackKey));
  return songs.filter((song) => {
    const key = trackKey(song);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function occurrences(songs: Track[], track: Track) {
  return songs.filter((s) => sameTrack(s, track)).length;
}

// An edit can be replayed after a crash or acknowledged by a snapshot before
// the local queue is drained. Never remove a different occurrence on replay.
export function removalState(songs: Track[], edit: Extract<Change, { kind: 'remove' }>) {
  const count = occurrences(songs, edit.track);
  if (count < edit.occurrences) return 'already-removed';
  return count === edit.occurrences && sameTrack(songs[edit.index], edit.track) ? 'ready' : 'conflict';
}

export function previewChanges(base: LibraryCopy, pending: Pending[]): LibraryCopy {
  if (!pending.length) return base;
  let { liked, playlists, albums } = base;
  for (const { change } of pending) {
    if (change.kind === 'album') albums = changeAlbum(albums ?? [], change.album, change.saved);
    else if (change.kind === 'like') {
      if (!change.liked) liked = liked.filter((t) => !sameTrack(t, change.track));
      else if (!liked.some((t) => sameTrack(t, change.track))) liked = [...liked, change.track];
    } else if (change.kind === 'create') {
      if (!playlists.some((p) => p.id === change.id))
        playlists = [...playlists, { id: change.id, name: change.name, songs: change.songs }];
    } else
      playlists = playlists.map((p) => {
        if (p.id !== change.id) return p;
        if (change.kind === 'add') return { ...p, songs: [...p.songs, ...newTracks(p.songs, change.songs)] };
        return removalState(p.songs, change) === 'ready'
          ? { ...p, songs: p.songs.filter((_, i) => i !== change.index) }
          : p;
      });
  }
  return { ...base, liked, playlists, albums };
}
