import { isRecord, type CatalogItem } from '../domain/music';
import { firstArtistName } from '../domain/userdata';

export interface Folder {
  id: string;
  name: string;
  lists: string[];
}
export const modes = { manual: 'My folders', language: 'By language', artist: 'By artist', decade: 'By decade' };
export type FolderMode = keyof typeof modes;
export function parseMode(value: unknown): FolderMode {
  return typeof value === 'string' && Object.hasOwn(modes, value) ? (value as FolderMode) : 'manual';
}
export function parseFolders(value: unknown): Folder[] {
  if (!Array.isArray(value)) return [];
  const used = new Set<string>();
  const ids = new Set<string>();
  const folders: Folder[] = [];
  for (const f of value) {
    if (
      !isRecord(f) ||
      typeof f.id !== 'string' ||
      !f.id.startsWith('f:') ||
      ids.has(f.id) ||
      typeof f.name !== 'string' ||
      !f.name.trim() ||
      !Array.isArray(f.lists)
    )
      continue;
    ids.add(f.id);
    const lists: string[] = [];
    for (const list of f.lists)
      if (typeof list === 'string' && !used.has(list)) {
        lists.push(list);
        used.add(list);
      }
    folders.push({ id: f.id, name: f.name.trim().slice(0, 50), lists });
  }
  return folders;
}
export const playlistKey = (list: CatalogItem) => ('groupId' in list ? 'group:' : 'personal:') + list.id;
export function moveList(folders: Folder[], key: string, target: string) {
  if (target && !folders.some((f) => f.id === target)) return folders;
  return folders.map((f) => {
    const rest = f.lists.filter((k) => k !== key);
    return { ...f, lists: f.id === target ? [...rest, key] : rest };
  });
}
function autoLabel(list: CatalogItem, mode: FolderMode) {
  const songs = list.songs ?? [];
  if (!songs.length) return 'Empty';
  const counts = new Map<string, number>();
  const labels = new Map<string, string>();
  for (const s of songs) {
    const label =
      mode === 'language'
        ? String(s.language ?? '')
            .trim()
            .toLowerCase()
        : mode === 'artist'
          ? firstArtistName(s)
          : /^\d{4}$/.test(String(s.year))
            ? String(s.year).slice(0, 3) + '0s'
            : '';
    if (!label) continue;
    const k = label.toLowerCase();
    counts.set(k, 1 + (counts.get(k) ?? 0));
    labels.set(k, mode === 'language' ? k[0].toUpperCase() + k.slice(1) : label);
  }
  if (!counts.size) return 'Unknown';
  for (const [k, n] of counts) if (n > songs.length / 2) return labels.get(k)!;
  return 'Mixed';
}
// Automatic groups are derived views. They never rewrite a manual folder or a playlist.
export function groupPlaylists(lists: CatalogItem[], folders: Folder[], mode: FolderMode) {
  const byList = new Map<string, string>();
  const groups = new Map<string, { name: string; items: CatalogItem[] }>();
  if (mode === 'manual') {
    for (const f of folders) {
      groups.set(f.id, { name: f.name, items: [] });
      for (const key of f.lists) byList.set(key, f.id);
    }
    if (folders.length) groups.set('unfiled', { name: 'Unfiled', items: [] });
  }
  for (const list of lists) {
    const key = playlistKey(list);
    if (mode === 'manual') {
      groups.get(byList.get(key) ?? 'unfiled')?.items.push(list);
      continue;
    }
    const label = autoLabel(list, mode);
    const id = mode + ':' + label.toLowerCase();
    if (!groups.has(id)) groups.set(id, { name: label, items: [] });
    groups.get(id)!.items.push(list);
  }
  return { byList, groups };
}
