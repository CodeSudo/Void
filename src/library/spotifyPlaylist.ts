import { isRecord, type Track } from '../domain/music';
import { credit, unavailable } from '../domain/tracks';

export interface ImportTrack {
  title: string;
  artist: string;
}
export interface ImportList {
  name: string;
  songs: ImportTrack[];
  skipped: number;
}
export const MAX_IMPORT = 10_000;

// Playlist exports contain metadata. Keep only titles and credits, never audio or account details.
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const clean = (value: unknown) =>
  text(value)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&amp;/g, '&')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

export function importKey(song: ImportTrack) {
  // Keep punctuation-only names distinct, and don't collapse different artist credits.
  return JSON.stringify([clean(song.title) || song.title, clean(song.artist) || song.artist]);
}

function entry(item: unknown): ImportTrack | null {
  if (!isRecord(item)) return null;
  const track = item?.track ?? item?.item ?? item;
  if (!isRecord(track) || item.episode || track.type === 'episode' || track.is_local) return null;
  const title = text(track.trackName || track.name || track.title);
  const first: unknown = Array.isArray(track.artists) ? track.artists[0] : null;
  const artist = text(track.artistName || track.artist || (isRecord(first) ? first.name : first));
  return title && artist ? { title, artist } : null;
}

function csvRows(source: string) {
  const firstLine = source.split(/\r?\n/, 1)[0];
  const separator = firstLine.includes('\t')
    ? '\t'
    : firstLine.includes(';') && !firstLine.includes(',')
      ? ';'
      : ',';
  const rows: string[][] = [];
  let row: string[] = [],
    field = '',
    quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"') {
      if (quoted && source[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && ch === separator) {
      row.push(field.trim());
      field = '';
    } else if (!quoted && (ch === '\n' || ch === '\r')) {
      row.push(field.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (quoted) throw new Error('Check the quotation marks in the CSV.');
  if (field || row.length) rows.push([...row, field.trim()]);
  const headers = (rows.shift() || []).map(clean);
  const title = headers.findIndex((h) => ['track name', 'track', 'title', 'name', 'song name'].includes(h));
  const artist = headers.findIndex((h) =>
    ['artist', 'artist name', 'artist names', 'artist name s', 'artists', 'track artists'].includes(h),
  );
  if (title < 0 || artist < 0) throw new Error('The CSV needs Track Name and Artist columns.');
  return rows.map((r) => ({ title: r[title], artist: r[artist] }));
}

export function parseSpotify(source: string, fileName = 'Spotify playlist') {
  const raw = source.replace(/^\uFEFF/, '').trim();
  const fallback = fileName.replace(/\.(json|csv)$/i, '') || 'Spotify playlist';
  let lists: unknown;
  if (raw.startsWith('{') || raw.startsWith('[')) {
    let root: unknown;
    try {
      root = JSON.parse(raw);
    } catch {
      throw new Error('This file is not valid JSON.');
    }
    lists = (isRecord(root) && root.playlists) || (Array.isArray(root) ? root : [root]);
  } else lists = [{ name: fallback, items: csvRows(raw) }];
  if (!Array.isArray(lists)) throw new Error('Choose a Spotify playlist export.');
  const result: ImportList[] = [];
  for (const list of lists) {
    if (!isRecord(list)) continue;
    const items = list.items || (isRecord(list.tracks) ? list.tracks.items : list.tracks);
    if (!Array.isArray(items)) continue;
    const songs = items.map(entry).filter((song) => song !== null);
    if (songs.length)
      result.push({
        name: text(list.name) || fallback,
        songs,
        skipped: items.length - songs.length,
      });
  }
  if (!result.length)
    throw new Error('No tracks found. Choose Playlist1.json or a playlist CSV with titles and artists.');
  return result;
}

export function playable(song: Track) {
  return !!song?.id && typeof song.name === 'string' && !unavailable(song);
}

export function bestMatch(input: ImportTrack, candidates: Track[]) {
  const title = clean(input.title);
  const artist = clean(input.artist.split(';')[0]);
  if (!title || !artist) return -1;
  return candidates.findIndex((song) => {
    if (!playable(song)) return false;
    const performers = text(credit(song));
    const matchesArtist =
      clean(performers) === artist || performers.split(/[,;]/).some((name) => clean(name) === artist);
    if (clean(song.name) === title && matchesArtist) return true;
    if (song.source !== 'youtube') return false;
    // YouTube Music artist channels and official uploads often wrap the same title.
    // Leave covers, live versions, remixes and ambiguous credits for manual review.
    const channel = clean(performers.replace(/\s*[-–—]\s*topic\s*$/i, ''));
    const video = clean(song.name.replace(/\s*[\[(]official (?:music )?(?:video|audio)[\])]\s*$/i, ''));
    return (channel === artist || matchesArtist) && (video === title || video === artist + ' ' + title);
  });
}
