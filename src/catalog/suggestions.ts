import type { Track } from '../domain/music';
import { credit } from '../domain/tracks';
import { relevance, searchKey } from './searchWords';

type Kind = 'Artist' | 'Song' | 'Album' | 'Playlist' | 'Recent';
export interface Hint {
  title: string;
  key: string;
  kind: Kind;
  by: string;
  image?: Track['image'];
}
// Give a new listener a small starting vocabulary before any catalog results.
// Names are suggestions only. A selection still runs a real, combined search.
const artists = [
  'Arijit Singh',
  'Shreya Ghoshal',
  'A. R. Rahman',
  'Kumar Sanu',
  'Lata Mangeshkar',
  'Kishore Kumar',
  'Anu Malik',
  'Sunidhi Chauhan',
  'Sonu Nigam',
  'Diljit Dosanjh',
  'Alka Yagnik',
  'Udit Narayan',
  'Neha Kakkar',
  'Anirudh Ravichander',
  'Sid Sriram',
  'Pritam',
];
export function hintIndex({
  recent = [],
  songs = [],
  albums = [],
  people = [],
  lists = [],
  initial = false,
}: {
  recent?: string[];
  songs?: Track[];
  albums?: Track[];
  people?: Track[];
  lists?: Track[];
  initial?: boolean;
}) {
  const rows: Hint[] = [];
  function add(title: string, kind: Kind, item?: Track) {
    const key = searchKey(title);
    if (key)
      rows.push({
        title,
        key,
        kind,
        image: item?.image,
        by: item && kind !== 'Artist' ? credit(item).replace(/\s*[-–—]\s*Topic$/i, '') : '',
      });
  }
  for (const person of people) add(person.name, 'Artist', person);
  for (const item of songs) {
    add(item.name, 'Song', item);
    for (const name of credit(item).split(',').slice(0, 3)) {
      const label = name.replace(/\s*[-–—]\s*Topic$/i, '').trim();
      if (label) add(label, 'Artist');
    }
  }
  for (const album of albums) add(album.name, 'Album', album);
  for (const list of lists) add(list.name, 'Playlist', list);
  for (const title of recent) add(title, 'Recent');
  if (initial) for (const artist of artists) add(artist, 'Artist');
  return rows;
}
export function rankHints(term: string, rows: Hint[], max = 6) {
  const query = searchKey(term);
  const seen = new Set<string>();
  const result: Hint[] = [];
  if (!query) return result;
  for (const { row } of rows
    .map((row) => ({ row, score: relevance(query, row.key) }))
    .filter((x) => x.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score || Number(!!b.row.image) - Number(!!a.row.image) || a.row.key.length - b.row.key.length,
    )) {
    if (seen.has(row.key)) continue;
    seen.add(row.key);
    result.push(row);
    if (result.length >= max) break;
  }
  return result;
}
export function correction(term: string, rows: Hint[]) {
  const key = searchKey(term);
  if (key.length < 4) return '';
  const hits = rankHints(
    term,
    rows.filter((h) => h.kind !== 'Recent'),
    1,
  );
  const hit = hits[0];
  return hit && relevance(key, hit.key) <= 2 ? hit.title : '';
}
