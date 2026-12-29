import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { loadEnv } from 'vite';

// Scan generated files, including lazy chunks. Never print a matched secret or file contents.
const names = ['SOUNDCLOUD_CLIENT_ID', 'SOUNDCLOUD_CLIENT_SECRET', 'QOBUZ_USER_ID', 'QOBUZ_TOKEN'];
const keys = names.flatMap((name) => [name, 'VITE_' + name]);
const env = loadEnv('production', process.cwd(), keys);
const values = keys.map((key) => env[key]).filter((value) => value?.length >= 10);
const forbidden = [
  ...keys,
  ...values,
  'secure.soundcloud.com/oauth/token',
  'api.soundcloud.com/oauth2/token',
  'X-User-Auth-Token',
];
const root = process.argv[2] || 'dist';
const files = await readdir(root, { recursive: true, withFileTypes: true });
let count = 0;
for (const file of files) {
  if (!file.isFile() || !/\.(?:m?js|css|html|map|json)$/.test(file.name)) continue;
  const contents = await readFile(join(file.parentPath, file.name), 'utf8');
  if (forbidden.some((marker) => contents.includes(marker))) {
    throw new Error('Provider configuration or authentication logic detected in browser output.');
  }
  count++;
}
if (!count) throw new Error('No browser output found.');
console.log(`Checked ${count} client files for provider credentials.`);
