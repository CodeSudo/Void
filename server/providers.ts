import { isRecord, type Track } from '../src/domain/music.js';
import { soundCloudClient } from './soundcloud.js';

export type Environment = Record<string, string | undefined>;
export type ProviderQuery =
  { provider: 'soundcloud' | 'qobuz'; query: string } | { provider: 'soundcloud'; track: string };

export function soundCloudId(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return;
  return /^(?:soundcloud:tracks:)?([1-9][0-9]{0,19})$/.exec(String(value))?.[1];
}

function mediaUrl(value: unknown, hosts: string[]) {
  if (typeof value !== 'string' || !value || value.length > 8192) return;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return;
    if (!hosts.some((domain) => url.hostname === domain || url.hostname.endsWith('.' + domain))) return;
    // Do not forward API credentials or private sharing tokens in metadata URLs.
    for (const key of url.searchParams.keys()) {
      if (
        /^(?:access_token|oauth_token|user_auth_token|secret_token|client_secret|authorization|x-user-auth-token|refresh_token)$/i.test(
          key,
        )
      )
        return;
    }
    return url.href;
  } catch {
    return;
  }
}

const label = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 500) : '');
const duration = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
const soundHosts = ['soundcloud.cloud', 'sndcdn.com', 'soundcloud.com'];
const qobuzHosts = ['qobuz.com'];

function soundTrack(raw: unknown): Track | null {
  if (
    !isRecord(raw) ||
    raw.streamable !== true ||
    raw.sharing === 'private' ||
    (raw.access != null && raw.access !== 'playable')
  )
    return null;
  const id = soundCloudId(raw.urn) ?? soundCloudId(raw.id);
  const name = label(raw.title);
  if (!id || !name) return null;
  const image = mediaUrl(raw.artwork_url, soundHosts)?.replace('-large.', '-t500x500.');
  return {
    id,
    name,
    source: 'soundcloud',
    primaryArtists: (isRecord(raw.user) && label(raw.user.username)) || 'Unknown Artist',
    image: image ? [{ url: image }] : [],
    duration: Math.floor(duration(raw.duration) / 1000),
  };
}

function qobuzTrack(raw: unknown): Track | null {
  if (!isRecord(raw) || (typeof raw.id !== 'number' && typeof raw.id !== 'string')) return null;
  const id = String(raw.id);
  const name = label(raw.title);
  if (!id || !name) return null;
  const image =
    isRecord(raw.album) && isRecord(raw.album.image) ? mediaUrl(raw.album.image.large, qobuzHosts) : undefined;
  const preview = mediaUrl(raw.previewUrl, qobuzHosts);
  return {
    id,
    name,
    source: 'qobuz',
    ...(isRecord(raw.album) && typeof raw.album.title === 'string' ? { album: raw.album.title } : {}),
    primaryArtists: (isRecord(raw.performer) && label(raw.performer.name)) || 'Unknown Artist',
    image: image ? [{ url: image }] : [],
    duration: duration(raw.duration),
    downloadUrl: preview ? [{ url: preview, quality: 'preview' }] : [],
  };
}

function tracks(items: unknown, parse: (value: unknown) => Track | null) {
  if (!Array.isArray(items)) throw new Error('Invalid catalog');
  return {
    tracks: items
      .slice(0, 25)
      .map(parse)
      .filter((item): item is Track => item !== null),
  };
}

export function createProviders(env: Environment, send: typeof fetch) {
  const soundCloud = soundCloudClient(env.SOUNDCLOUD_CLIENT_ID || '', env.SOUNDCLOUD_CLIENT_SECRET || '', send);
  const userId = env.QOBUZ_USER_ID;
  const authToken = env.QOBUZ_TOKEN;
  return async (params: ProviderQuery, signal: AbortSignal) => {
    if ('track' in params) {
      const streams = await soundCloud('/soundcloud:tracks:' + params.track + '/streams', signal);
      if (isRecord(streams)) {
        const url = mediaUrl(streams.hls_aac_160_url, soundHosts) ?? mediaUrl(streams.hls_aac_96_url, soundHosts);
        if (url) return { url };
      }
      throw new Error('Track unavailable');
    }
    if (params.provider === 'soundcloud') {
      const data = await soundCloud(
        '?' + new URLSearchParams({ q: params.query, limit: '25', access: 'playable' }),
        signal,
      );
      return tracks(isRecord(data) ? data.collection : data, soundTrack);
    }
    if (!userId || !authToken) throw new Error('Qobuz disabled');
    const url =
      'https://www.qobuz.com/api.json/0.2/catalog/search?' +
      new URLSearchParams({ query: params.query, limit: '25' });
    const response = await send(url, {
      headers: { 'X-User-Auth-Token': authToken, 'X-User-Id': userId, Accept: 'application/json' },
      redirect: 'error',
      signal,
    });
    if (!response.ok) throw new Error('Qobuz request failed');
    const data: unknown = await response.json();
    return tracks(isRecord(data) && isRecord(data.tracks) ? data.tracks.items : null, qobuzTrack);
  };
}
