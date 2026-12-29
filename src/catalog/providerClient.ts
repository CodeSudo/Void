import { isRecord, trackList, type TrackId } from '../domain/music';

export class ProviderDisabled extends Error {}

type GetToken = () => Promise<string> | undefined;

export function providerClient(getToken: GetToken, send: typeof fetch = fetch) {
  async function get(params: Record<string, string>, signal?: AbortSignal) {
    const token = await getToken();
    if (!token) throw new Error('Sign in required');
    const timeout = AbortSignal.timeout(15_000);
    const response = await send('/api/catalog?' + new URLSearchParams(params), {
      headers: { Authorization: 'Bearer ' + token },
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.status === 503) throw new ProviderDisabled();
    if (!response.ok) throw new Error('Catalog unavailable');
    const data: unknown = await response.json();
    if (!isRecord(data)) throw new Error('Unexpected catalog response');
    return data;
  }

  function search(provider: 'soundcloud' | 'qobuz') {
    return async (query: string, signal?: AbortSignal) => {
      const data = await get({ provider, q: query }, signal);
      if (!Array.isArray(data.tracks)) throw new Error('Missing tracks');
      return trackList(data.tracks).filter((song) => song.source === provider);
    };
  }

  return {
    soundcloud: {
      name: 'SoundCloud',
      search: search('soundcloud'),
      async getStreamUrl(id: TrackId, signal?: AbortSignal) {
        const data = await get({ provider: 'soundcloud', track: String(id) }, signal);
        if (typeof data.url !== 'string' || !data.url.startsWith('https://'))
          throw new Error('No stream available');
        return data.url;
      },
    },
    qobuz: { name: 'Qobuz', search: search('qobuz') },
  };
}
