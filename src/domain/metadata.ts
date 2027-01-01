import { isRecord, type Contributor, type Track } from './music';
import { credit } from './tracks';

function label(value: unknown) {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim().slice(0, 160) : '';
}
export function albumOf(song: Track) {
  const album = song.album;
  const name = isRecord(album) ? label(album.name || album.title) : label(album);
  const id = label(isRecord(album) ? album.id || song.albumId : song.albumId);
  return name || id ? { name, id } : null;
}

// Prefer structured credits. Older saved tracks only have a comma-separated byline.
export function creditsOf(song: Track, separateRoles = false) {
  const people = new Map<string, Contributor>();
  function add(value: unknown, fallback: string, ids: unknown = '') {
    const values = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [value];
    const keys = String(ids ?? '').split(',');
    values.forEach((item, index) => {
      const obj = isRecord(item) ? item : null;
      const name = label(obj ? obj.name || obj.title : item);
      if (!name) return;
      const id = label(obj?.id ?? keys[index]);
      const role = label(obj?.role || obj?.type) || fallback;
      // Search needs every role even when the same person sang and composed.
      // Saved bylines and contributor menus still show each person once.
      const key = name.toLowerCase() + (separateRoles ? ':' + role.toLowerCase() : '');
      const previous = people.get(key);
      if (!previous) people.set(key, { name, id, role });
      else {
        if (!previous.id) previous.id = id;
        if (role !== 'Artist' && previous.role === 'Artist') previous.role = role;
      }
    });
  }
  add(song.contributors, 'Artist');
  if (isRecord(song.artists)) {
    add(song.artists.primary, 'Artist');
    add(song.artists.featured, 'Featured');
    add(song.artists.all, 'Artist');
  } else add(song.artists, 'Artist');
  if (!song.contributors?.length) add(song.primaryArtists, 'Artist', song.primaryArtistsId || song.artistId);
  add(song.singers, 'Singer');
  add(song.composers, 'Composer');
  add(song.music, 'Composer');
  if (!people.size) add(credit(song), 'Artist', song.artistId);
  return [...people.values()];
}

export function songMetadata(song: Track) {
  const album = albumOf(song);
  const contributors = creditsOf(song);
  return {
    ...(album ? { album } : {}),
    ...(contributors.length ? { contributors } : {}),
    ...(label(song.language) ? { language: label(song.language) } : {}),
    ...(label(song.year) ? { year: label(song.year) } : {}),
  };
}
