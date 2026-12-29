import { isRecord } from '../src/domain/music.js';

type Token = { access: string; refresh?: string; expiresAt: number };

// Reuse one token and coalesce concurrent renewals within a warm function instance.
export function soundCloudClient(id: string, secret: string, send: typeof fetch) {
  let token: Token | undefined;
  let pending: Promise<Token> | undefined;

  async function issue(refresh?: string): Promise<Token> {
    const body: Record<string, string> = refresh
      ? { grant_type: 'refresh_token', refresh_token: refresh, client_id: id, client_secret: secret }
      : { grant_type: 'client_credentials' };
    const headers = new Headers({
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    });
    if (!refresh) headers.set('Authorization', 'Basic ' + Buffer.from(id + ':' + secret).toString('base64'));
    const response = await send('https://secure.soundcloud.com/oauth/token', {
      method: 'POST',
      headers,
      body: new URLSearchParams(body),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (refresh && (response.status === 400 || response.status === 401)) return issue();
    if (!response.ok) throw new Error('Authorization unavailable');
    const data: unknown = await response.json();
    if (!isRecord(data) || typeof data.access_token !== 'string' || !data.access_token)
      throw new Error('Missing access token');
    const seconds = Number(data.expires_in);
    const ttl = Number.isFinite(seconds) && seconds > 0 ? seconds : 3600;
    return {
      access: data.access_token,
      refresh: typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
      expiresAt: Date.now() + (ttl - Math.min(60, ttl / 10)) * 1000,
    };
  }
  async function authorize() {
    if (!id || !secret) throw new Error('SoundCloud disabled');
    if (token && token.expiresAt > Date.now()) return token;
    pending ??= issue(token?.refresh)
      .then((next) => (token = next))
      .finally(() => {
        pending = undefined;
      });
    return pending;
  }

  return async (path: string, signal: AbortSignal) => {
    const url = 'https://api.soundcloud.com/tracks' + path;
    const request = (auth: Token) =>
      send(url, {
        headers: { Authorization: 'OAuth ' + auth.access, Accept: 'application/json' },
        signal,
        redirect: 'error',
      });
    const auth = await authorize();
    let response = await request(auth);
    if (response.status === 401) {
      if (token === auth) token.expiresAt = 0;
      response = await request(await authorize());
    }
    if (!response.ok) throw new Error('SoundCloud request failed');
    const data: unknown = await response.json();
    return data;
  };
}
