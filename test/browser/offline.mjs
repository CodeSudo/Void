import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const root = 'dist';
const read = (file) => readFileSync(join(root, file));
const sw = read('sw.js').toString();
const manifest = JSON.parse(read('manifest.webmanifest'));
for (const icon of manifest.icons) {
  const png = read(icon.src);
  assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes);
  assert.ok(sw.includes(icon.src));
}
for (const file of readdirSync('dist/assets'))
  if (/\.(js|css)$/.test(file)) assert.ok(sw.includes('assets/' + file));
for (const screen of ['LibraryPage', 'DetailsPage', 'SearchPage', 'SettingsPage', 'ArtistPage', 'MoodPage']) {
  assert.ok(
    readdirSync('dist/assets').some((file) => file.startsWith(screen + '-') && file.endsWith('.js')),
    screen + ' must load separately',
  );
}
console.log('Verified install icons and offline cache for deferred screens.');

// Run this with CHROME_BIN set locally, or use Chrome on the Linux CI runner.
// Bundle the real UI with a tiny isolated account fixture instead of shipping
// any test login, network switch or sample data inside the production app.
const { outputFiles } = await build({
  entryPoints: ['test/browser/scenario.js'],
  outdir: 'fixture',
  write: false,
  bundle: true,
  jsx: 'automatic',
  define: {
    'process.env.NODE_ENV': '"production"',
    'import.meta.env': JSON.stringify({ BASE_URL: './', PROD: true, VITE_YT_API_BASE: 'https://fixture.invalid' }),
  },
  plugins: [
    {
      name: 'test-account',
      setup(b) {
        b.onResolve({ filter: /^(.*\/firebase|firebase\/auth|firebase\/firestore)$/ }, () => ({
          path: join(process.cwd(), 'test/browser/cloud.js'),
        }));
      },
    },
  ],
});
const script = outputFiles.find((file) => file.path.endsWith('.js')).contents;
if (!process.env.GITHUB_ACTIONS && !process.env.CHROME_BIN) {
  console.log('Set CHROME_BIN to also run the offline browser test.');
  process.exit(0);
}

const html = read('index.html')
  .toString()
  .replace(/<link [^>]*fonts\.[^>]+>/g, '');
const main = html.match(/<script[^>]*src="\.\/(assets\/[^"]+\.js)"/)[1];
const allowed = new Set([
  'sw.js',
  'manifest.webmanifest',
  'index.html',
  ...readdirSync('dist/assets').map((f) => 'assets/' + f),
  ...readdirSync('dist/icons').map((f) => 'icons/' + f),
]);
const types = {
  js: 'application/javascript',
  css: 'text/css',
  html: 'text/html',
  png: 'image/png',
  webmanifest: 'application/manifest+json',
};
for (const width of [390, 1280]) {
  const profile = mkdtempSync(join(tmpdir(), 'void-offline-'));
  const installed = Promise.withResolvers();
  const restarted = Promise.withResolvers();
  let disconnected = false;
  const server = createServer(async (req, res) => {
    if (req.method === 'POST') {
      if (req.url === '/disconnect') installed.resolve();
      if (req.url === '/pass' && disconnected) restarted.resolve();
      if (req.url === '/error') {
        let message = '';
        for await (const chunk of req) message += chunk;
        (disconnected ? restarted : installed).reject(Error(message));
      }
      res.end();
      return;
    }
    const path = req.url.slice(1) || 'index.html';
    if (disconnected || !allowed.has(path)) {
      res.writeHead(503).end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', types[path.split('.').at(-1)] || 'application/octet-stream');
    res.end(path === main ? script : path === 'index.html' ? html : read(path));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  async function run(result) {
    const chrome = spawn(
      process.env.CHROME_BIN || 'google-chrome',
      [
        '--headless',
        '--disable-gpu',
        '--disable-dev-shm-usage',
        '--disable-background-networking',
        '--no-first-run',
        '--autoplay-policy=no-user-gesture-required',
        '--user-data-dir=' + profile,
        '--window-size=' + width + ',844',
        'http://127.0.0.1:' + server.address().port + (disconnected ? '/?offline' : '/'),
      ],
      { stdio: 'ignore' },
    );
    chrome.on('error', result.reject);
    chrome.on('exit', (code) => result.reject(Error('Browser exited ' + code)));
    const timer = setTimeout(
      () => result.reject(Error('Browser timed out ' + (disconnected ? 'after' : 'before') + ' disconnect')),
      // The online session covers the full UI. The offline boot has its own budget.
      disconnected ? 45000 : 75000,
    );
    try {
      await result.promise;
    } finally {
      clearTimeout(timer);
      chrome.kill();
      if (chrome.pid && chrome.exitCode === null)
        await Promise.race([once(chrome, 'exit'), new Promise((r) => setTimeout(r, 2000))]);
    }
  }
  try {
    await run(installed);
    disconnected = true;
    await run(restarted);
    console.log(
      width,
      'PASS – 10,000-song scrolling, sorted playback, keyboard help, album retry, bitrate recovery, profiles, follow, Blend, activity, cards, playlist notes and versions, play history, deletion and private sessions, On Repeat, Rediscover, Daylist, badges, pick reasons, taste balance, recap playback, shared queue, guest requests, host moderation, combined search, multilingual suggestions, category filters, lyric lookup, weekly picks, Smart Shuffle, saved albums, filtered mixes, versions, charts, taste controls, playlist tools, recovery, gestures, commands, fullscreen lyrics, personalized Home, library picker, settings search, mood filters, folders, month view, pause and retry, gapless promotion, interrupted fades, offline queue advance, offline browser restart, local playback, private library, account isolation, reload and reconnect sync.',
    );
  } finally {
    server.closeAllConnections();
    server.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
