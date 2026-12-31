import { APIs, API_BASE } from './api';
import { fetchResults } from './catalog';
import { trackList, isRecord, isTrack } from '../domain/music';
import { findExact, type SongRef } from '../domain/invites';

// Invite URLs carry an identity, never a media URL. Resolve it within the recipient's provider session.
export function readSong(ref: SongRef, signal: AbortSignal) {
  return findExact(ref, async ({ source, id, name }) => {
    if (source === 'saavn') {
      try {
        const { data } = await fetchResults<{ data: unknown }>(API_BASE + '/songs?id=' + encodeURIComponent(id), {
          signal,
        });
        const tracks = isTrack(data) ? [data] : trackList(isRecord(data) ? data.songs : data);
        if (tracks.some((song) => String(song.id) === id && song.downloadUrl?.length)) return tracks;
      } catch (error) {
        if (signal.aborted) throw error;
      }
    }
    return APIs[source].search(name, signal);
  });
}
