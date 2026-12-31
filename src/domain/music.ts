export const providers = ['saavn', 'itunes', 'soundcloud', 'qobuz', 'youtube'] as const;
export type Provider = (typeof providers)[number];
export type Repeat = 'none' | 'one' | 'all';
export type TrackId = string | number;
export interface Resource {
  url: string;
  quality?: string;
}
export type Artwork = string | Resource[] | null;
export interface TrackIdentity {
  id: TrackId;
  source?: Provider;
}

// Catalogs have different shapes for credits. Resolve them in credit() before display.
export interface Credits {
  primaryArtists?: unknown;
  artists?: unknown;
  artist?: unknown;
  channelName?: string;
  channel?: unknown;
  author?: unknown;
  uploader?: unknown;
  subtitle?: string;
}

export interface Track extends TrackIdentity, Credits {
  name: string;
  title?: string;
  image?: Artwork;
  artistId?: TrackId;
  primaryArtistsId?: TrackId;
  downloadUrl?: Resource[];
  duration?: number | string;
  previewDuration?: number;
  language?: string;
  year?: string | number;
  album?: unknown;
  albumId?: TrackId;
  music?: unknown;
  composers?: unknown;
  singers?: unknown;
  contributors?: Contributor[];
  playedAt?: number;
}
export interface Contributor {
  name: string;
  id: string;
  role: string;
}
export interface CatalogItem extends Track {
  type?: string;
  songs?: Track[];
  mix?: boolean;
  custom?: boolean;
  shared?: boolean;
  color?: string;
  query?: string;
}
export interface Artist extends Track {
  id: string;
}
export interface Playlist extends CatalogItem {
  id: string;
  songs: Track[];
  shareId?: string;
}
export interface Group extends Playlist {
  groupId: string;
  ownerUid: string;
  members: string[];
  joinOpen: boolean;
}
export function isGroup(list: Playlist): list is Group {
  return 'groupId' in list && typeof list.groupId === 'string';
}
export interface PlaybackSnapshot {
  queue: Track[];
  qIndex: number;
  position: number;
  repeatMode: Repeat;
  isShuffle: boolean;
  isPlaying: boolean;
  volume: number;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function isProvider(value: unknown): value is Provider {
  return providers.some((name) => name === value);
}
export function isResource(value: unknown): value is Resource {
  return isRecord(value) && typeof value.url === 'string';
}
export function isTrack(value: unknown): value is Track {
  return (
    isRecord(value) &&
    (typeof value.id === 'string' || typeof value.id === 'number') &&
    typeof value.name === 'string' &&
    (value.source == null || isProvider(value.source)) &&
    (value.downloadUrl == null || (Array.isArray(value.downloadUrl) && value.downloadUrl.every(isResource)))
  );
}
export function trackList(value: unknown): Track[] {
  return Array.isArray(value) ? value.filter(isTrack) : [];
}
