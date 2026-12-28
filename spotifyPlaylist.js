import { credit, unavailable } from './tracks.js';

// Playlist exports contain metadata. Keep only titles and credits, never audio or account details.
const text = value => typeof value === 'string' ? value.trim() : '';
const clean = value => text(value).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
  .replace(/&amp;/g, '&').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

function entry(item) {
  const track = item?.track ?? item?.item ?? item;
  if (!track || item?.episode || track.type === 'episode' || track.is_local) return null;
  const title = text(track.trackName || track.name || track.title);
  const artist = text(track.artistName || track.artist || track.artists?.[0]?.name || track.artists?.[0]);
  return title && artist ? { title, artist } : null;
}

function csvRows(source) {
  const firstLine = source.split(/\r?\n/, 1)[0];
  const separator = firstLine.includes('\t') ? '\t' : firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"') {
      if (quoted && source[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && ch === separator) {
      row.push(field.trim()); field = '';
    } else if (!quoted && (ch === '\n' || ch === '\r')) {
      row.push(field.trim());
      if (row.some(Boolean)) rows.push(row);
      row = []; field = '';
    } else field += ch;
  }
  if (quoted) throw new Error('Check the quotation marks in the CSV.');
  if (field || row.length) rows.push([...row, field.trim()]);
  const headers = (rows.shift() || []).map(clean);
  const title = headers.findIndex(h => ['track name', 'track', 'title', 'name', 'song name'].includes(h));
  const artist = headers.findIndex(h => ['artist', 'artist name', 'artist names', 'artist name s', 'artists', 'track artists'].includes(h));
  if (title < 0 || artist < 0) throw new Error('The CSV needs Track Name and Artist columns.');
  return rows.map(r => ({ title: r[title], artist: r[artist] }));
}

export function parseSpotify(source, fileName = 'Spotify playlist') {
  const raw = source.replace(/^\uFEFF/, '').trim();
  const fallback = fileName.replace(/\.(json|csv)$/i, '') || 'Spotify playlist';
  let lists;
  if (raw.startsWith('{') || raw.startsWith('[')) {
    let root;
    try { root = JSON.parse(raw); } catch { throw new Error('This file is not valid JSON.'); }
    lists = root?.playlists || (Array.isArray(root) ? root : [root]);
  } else lists = [{ name: fallback, items: csvRows(raw) }];
  if (!Array.isArray(lists)) throw new Error('Choose a Spotify playlist export.');
  const result = [];
  for (const list of lists) {
    const items = list?.items || list?.tracks?.items || list?.tracks;
    if (!Array.isArray(items)) continue;
    const songs = items.map(entry).filter(Boolean);
    for (let i = 0; i < songs.length; i += 200) {
      const part = songs.length > 200 ? ' · Part ' + (1 + i / 200) : '';
      result.push({ name: (text(list.name) || fallback) + part, songs: songs.slice(i, i + 200), skipped: items.length - songs.length });
    }
  }
  if (!result.length) throw new Error('No tracks found. Choose Playlist1.json or a playlist CSV with titles and artists.');
  return result;
}

function playable(song) {
  if (!song?.id || typeof song.name !== 'string' || unavailable(song)) return false;
  return song.source === 'youtube' || song.downloadUrl?.some(item => item?.url);
}

export function bestMatch(input, candidates) {
  const title = clean(input.title);
  const artist = clean(input.artist.split(';')[0]);
  if (!title || !artist) return -1;
  return candidates.findIndex(song => {
    if (!playable(song) || clean(song.name) !== title) return false;
    const performers = text(credit(song));
    return clean(performers) === artist || performers.split(/[,;]/).some(name => clean(name) === artist);
  });
}

export async function matchNames(songs, search, signal, progress) {
  const output = [];
  const cache = new Map();
  for (const song of songs) {
    if (signal.aborted) return null;
    const query = song.title + ' ' + song.artist;
    let choices = cache.get(query);
    let failed = false;
    if (!choices) {
      try {
        choices = (await search(query, signal)).filter(playable).slice(0, 5);
        cache.set(query, choices);
      } catch { failed = true; choices = []; }
    }
    if (signal.aborted) return null;
    output.push({ ...song, choices, selected: bestMatch(song, choices), failed });
    progress(output.length);
  }
  return output;
}
