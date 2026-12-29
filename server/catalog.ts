import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createProviders, soundCloudId, type Environment, type ProviderQuery } from './providers.js';

type Verify = (token: string, projectId: string) => Promise<string>;
async function firebaseUser(token: string, projectId: string) {
  const name = 'void-catalog-' + projectId;
  const app = getApps().find((app) => app.name === name) ?? initializeApp({ projectId }, name);
  return (await getAuth(app).verifyIdToken(token)).uid;
}

function parse(params: URLSearchParams): ProviderQuery | undefined {
  const provider = params.get('provider');
  if (provider !== 'soundcloud' && provider !== 'qobuz') return;
  if (params.size !== 2) return;
  const query = params.get('q')?.trim();
  if (query && query.length <= 200 && !/[\x00-\x1f\x7f]/.test(query)) return { provider, query };
  const track = soundCloudId(params.get('track'));
  if (track && provider === 'soundcloud') return { provider, track };
}

function reply(data: unknown, status = 200) {
  const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  if (status === 405) headers.set('Allow', 'GET');
  if (status === 429) headers.set('Retry-After', '60');
  return Response.json(data, { status, headers });
}

// This burst limit is local to one function instance. Deployment-wide quotas belong at the gateway.
function burstLimit() {
  const counters = new Map<string, { count: number; until: number }>();
  return (uid: string) => {
    const now = Date.now();
    const entry = counters.get(uid);
    if (entry && now < entry.until) return ++entry.count <= 90;
    counters.delete(uid);
    if (counters.size >= 2048) {
      const oldest = counters.keys().next().value;
      if (oldest !== undefined) counters.delete(oldest);
    }
    counters.set(uid, { count: 1, until: now + 60_000 });
    return true;
  };
}

export function createCatalogHandler(env: Environment, send: typeof fetch = fetch, verify: Verify = firebaseUser) {
  const lookup = createProviders(env, send);
  const allow = burstLimit();
  const project = env.VITE_FIREBASE_PROJECT_ID;
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'GET') return reply({ error: 'method_not_allowed' }, 405);
    const token = /^Bearer ([A-Za-z0-9._-]{1,8192})$/i.exec(request.headers.get('authorization') || '')?.[1];
    if (!token) return reply({ error: 'unauthorized' }, 401);
    const input = parse(new URL(request.url).searchParams);
    if (!input) return reply({ error: 'invalid_request' }, 400);
    if (!project) return reply({ error: 'unavailable' }, 503);
    let uid: string;
    try {
      uid = await verify(token, project);
    } catch {
      return reply({ error: 'unauthorized' }, 401);
    }
    if (!uid) return reply({ error: 'unauthorized' }, 401);
    if (!allow(uid)) return reply({ error: 'rate_limited' }, 429);
    const configured =
      input.provider === 'soundcloud'
        ? env.SOUNDCLOUD_CLIENT_ID && env.SOUNDCLOUD_CLIENT_SECRET
        : env.QOBUZ_USER_ID && env.QOBUZ_TOKEN;
    if (!configured) return reply({ error: 'provider_disabled' }, 503);
    try {
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]);
      return reply(await lookup(input, signal));
    } catch {
      return reply({ error: 'provider_unavailable' }, 502);
    }
  };
}
