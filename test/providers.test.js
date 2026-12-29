import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalogHandler } from '../server/catalog.ts';
import { providerClient, ProviderDisabled } from '../src/catalog/providerClient.ts';
import { attachStream } from '../src/player/soundCloudStream.ts';
import vercel from '../api/catalog.ts';

const env = {
  VITE_FIREBASE_PROJECT_ID: 'demo-void-qa',
  SOUNDCLOUD_CLIENT_ID: 'fake-client',
  SOUNDCLOUD_CLIENT_SECRET: 'fake-private-value',
  QOBUZ_USER_ID: 'fake-user',
  QOBUZ_TOKEN: 'fake-provider-token',
};
const endpoint = 'https://void.example/api/catalog?';
const request = (params = 'provider=soundcloud&q=something', options = {}) =>
  new Request(endpoint + params, { headers: { authorization: 'Bearer user-fixture' }, ...options });
const verify = async (token, project) => {
  assert.equal(token, 'user-fixture');
  assert.equal(project, env.VITE_FIREBASE_PROJECT_ID);
  return 'account-1';
};

test('the deployed entry point requires a session and only accepts GET', async () => {
  const response = await vercel.fetch(request(undefined, { headers: {} }));
  assert.equal(response.status, 401);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.equal((await vercel.fetch(request(undefined, { method: 'POST' }))).status, 405);
});

test('invalid sessions, extra arguments, arbitrary sources and malformed track IDs never reach a provider', async () => {
  let calls = 0;
  const send = async () => {
    calls++;
    throw new Error('unreachable');
  };
  const denied = createCatalogHandler(env, send, async () => {
    throw new Error('bad session');
  });
  assert.equal((await denied(request())).status, 401);
  const handle = createCatalogHandler(env, send, verify);
  for (const input of [
    'provider=unknown&q=x',
    'provider=qobuz&track=12',
    'provider=soundcloud&track=12%2F3',
    'provider=soundcloud&q=a&token=extra',
    'provider=soundcloud&q=a&q=b',
    'provider=qobuz&q=%20',
    'provider=qobuz&q=' + 'x'.repeat(201),
  ]) {
    assert.equal((await handle(request(input))).status, 400);
  }
  const disabled = createCatalogHandler({ VITE_FIREBASE_PROJECT_ID: env.VITE_FIREBASE_PROJECT_ID }, send, verify);
  assert.equal((await disabled(request())).status, 503);
  assert.equal((await disabled(request('provider=qobuz&q=test'))).status, 503);
  assert.equal(calls, 0);
});

test('the browser sends a fresh Firebase token only to the same-origin route and receives normalized metadata', async () => {
  let calls = 0;
  const handle = createCatalogHandler(
    env,
    async (url, options) => {
      calls++;
      const parsed = new URL(url);
      assert.equal(parsed.origin, 'https://www.qobuz.com');
      assert.equal(parsed.searchParams.get('query'), 'a & b');
      assert.equal(options.headers['X-User-Auth-Token'], env.QOBUZ_TOKEN);
      assert.equal(options.headers['X-User-Id'], env.QOBUZ_USER_ID);
      assert.equal(options.headers.Authorization, undefined);
      assert.equal(options.redirect, 'error');
      return Response.json({
        privateToken: env.QOBUZ_TOKEN,
        tracks: {
          items: [
            {
              id: 1,
              title: 'Sample',
              performer: { name: 'Artist' },
              previewUrl: 'https://static.qobuz.com/test',
              secret: env.QOBUZ_TOKEN,
            },
            {
              id: 2,
              title: 'Unavailable',
              previewUrl: 'https://qobuz.com.invalid/media',
              album: { image: { large: 'data:invalid' } },
            },
            {
              id: 3,
              title: 'Private URL',
              previewUrl: 'https://static.qobuz.com/test?user_auth_token=' + env.QOBUZ_TOKEN,
            },
            { title: 'No ID' },
            null,
          ],
        },
      });
    },
    verify,
  );
  const client = providerClient(
    async () => 'user-fixture',
    async (path, options) => {
      assert.ok(path.startsWith('/api/catalog?'));
      assert.equal(options.mode, 'same-origin');
      assert.equal(options.redirect, 'error');
      assert.equal(options.headers.Authorization, 'Bearer user-fixture');
      const response = await handle(new Request(new URL(path, endpoint), options));
      assert.ok(!(await response.clone().text()).includes(env.QOBUZ_TOKEN));
      return response;
    },
  );
  const tracks = await client.qobuz.search('a & b');
  assert.deepEqual(
    tracks.map((t) => t.id),
    ['1', '2', '3'],
  );
  assert.equal(tracks[0].downloadUrl[0].quality, 'preview');
  assert.equal(tracks[1].downloadUrl.length, 0);
  assert.equal(tracks[2].downloadUrl.length, 0);
  assert.equal(calls, 1);
});

test('SoundCloud shares a token across concurrent searches, strips private fields and filters restricted items', async () => {
  let grants = 0,
    searches = 0;
  const handle = createCatalogHandler(
    env,
    async (url, options) => {
      assert.equal(options.redirect, 'error');
      if (url === 'https://secure.soundcloud.com/oauth/token') {
        grants++;
        assert.equal(
          options.headers.get('Authorization'),
          'Basic ' + Buffer.from(env.SOUNDCLOUD_CLIENT_ID + ':' + env.SOUNDCLOUD_CLIENT_SECRET).toString('base64'),
        );
        assert.equal(String(options.body), 'grant_type=client_credentials');
        return Response.json({ access_token: 'fake-oauth', expires_in: 3600 });
      }
      searches++;
      assert.equal(options.headers.Authorization, 'OAuth fake-oauth');
      assert.equal(new URL(url).origin, 'https://api.soundcloud.com');
      const sample = {
        urn: 'soundcloud:tracks:42',
        title: 'Example',
        duration: 12000,
        streamable: true,
        access: 'playable',
        user: { username: 'Uploader', private: 'hidden' },
        token: 'fake-oauth',
      };
      return Response.json({
        collection: [
          sample,
          { ...sample, access: 'blocked' },
          { ...sample, sharing: 'private' },
          { ...sample, streamable: false },
          null,
        ],
      });
    },
    verify,
  );
  const responses = await Promise.all([handle(request()), handle(request())]);
  assert.equal(grants, 1);
  assert.equal(searches, 2);
  for (const response of responses) {
    assert.deepEqual(await response.json(), {
      tracks: [
        { id: '42', source: 'soundcloud', name: 'Example', duration: 12, image: [], primaryArtists: 'Uploader' },
      ],
    });
  }
});

test('SoundCloud retries an expired grant once and returns only the approved HLS URL', async () => {
  const output = 'https://playback.media-streaming.soundcloud.cloud/42/playlist.m3u8?Policy=test';
  let grants = 0,
    attempts = 0;
  const handle = createCatalogHandler(
    env,
    async (url, options) => {
      if (url === 'https://secure.soundcloud.com/oauth/token') {
        grants++;
        if (grants === 2) {
          assert.equal(options.body.get('grant_type'), 'refresh_token');
          assert.equal(options.body.get('refresh_token'), 'fake-refresh');
        }
        return Response.json({ access_token: 'access-' + grants, refresh_token: 'fake-refresh', expires_in: 300 });
      }
      assert.equal(url, 'https://api.soundcloud.com/tracks/soundcloud:tracks:42/streams');
      if (++attempts === 1) return new Response(null, { status: 401 });
      assert.equal(options.headers.Authorization, 'OAuth access-2');
      return Response.json({
        hls_aac_160_url: 'https://example.invalid/track',
        hls_aac_96_url: output,
        private: 'fake-refresh',
      });
    },
    verify,
  );
  const res = await handle(request('provider=soundcloud&track=42'));
  assert.deepEqual(await res.json(), { url: output });
  assert.equal(grants, 2);
  assert.equal(attempts, 2);
});

test('upstream error details and redirects never become browser responses', async () => {
  const fail = async () =>
    new Response(env.QOBUZ_TOKEN, { status: 302, headers: { location: 'https://example.invalid' } });
  const handle = createCatalogHandler(env, fail, verify);
  const response = await handle(request('provider=qobuz&q=test'));
  assert.equal(response.status, 502);
  assert.equal(response.headers.has('location'), false);
  assert.deepEqual(await response.json(), { error: 'provider_unavailable' });
});

test('a burst from one account is limited independently of other accounts', async () => {
  let calls = 0;
  const handle = createCatalogHandler(
    env,
    async () => {
      calls++;
      return Response.json({ tracks: { items: [] } });
    },
    async (token) => token,
  );
  for (let i = 0; i < 90; i++) assert.equal((await handle(request('provider=qobuz&q=test'))).status, 200);
  assert.equal((await handle(request('provider=qobuz&q=test'))).status, 429);
  assert.equal(
    (await handle(request('provider=qobuz&q=test', { headers: { Authorization: 'Bearer second' } }))).status,
    200,
  );
  assert.equal(calls, 91);
});

test('signed-out clients do not fetch and a disabled catalog produces a distinct UI error', async () => {
  let called = false;
  const send = async () => {
    called = true;
    return Response.json({ error: 'provider_disabled' }, { status: 503 });
  };
  await assert.rejects(providerClient(() => undefined, send).qobuz.search('sample'), /Sign in/);
  assert.equal(called, false);
  await assert.rejects(providerClient(async () => 'fixture', send).soundcloud.search('sample'), ProviderDisabled);
});

test('switching sources detaches streaming and ignores late events', async () => {
  const element = { canPlayType: () => '' };
  let destroyed = false,
    failures = 0,
    notify;
  class Player {
    static isSupported() {
      return true;
    }
    static Events = { ERROR: 'error' };
    on(_evt, fn) {
      notify = fn;
    }
    loadSource(url) {
      assert.equal(url, 'fixture');
    }
    attachMedia(el) {
      assert.equal(el, element);
    }
    destroy() {
      destroyed = true;
    }
  }
  const controller = new AbortController();
  await attachStream(
    element,
    'fixture',
    controller.signal,
    () => failures++,
    async () => ({ default: Player }),
  );
  notify(null, { fatal: false });
  controller.abort();
  assert.equal(destroyed, true);
  notify(null, { fatal: true });
  assert.equal(failures, 0);
});

test('native HLS playback releases the playlist when the account changes', async () => {
  const element = {
    canPlayType: () => 'probably',
    pause() {
      this.paused = true;
    },
    removeAttribute() {
      delete this.src;
    },
    load() {},
  };
  const controller = new AbortController();
  await attachStream(element, 'fixture', controller.signal, assert.fail);
  assert.equal(element.src, 'fixture');
  controller.abort();
  assert.equal(element.paused, true);
  assert.equal(element.src, undefined);
});
