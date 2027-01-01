import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'void-offline',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        const worker = readFileSync('scripts/sw.js', 'utf8');
        const staticFiles = [
          'manifest.webmanifest',
          'icons/icon-192.png',
          'icons/icon-512.png',
          'icons/maskable-512.png',
          'icons/apple-touch-icon.png',
        ];
        const assets = [
          ...new Set([
            'index.html',
            ...staticFiles,
            ...Object.keys(bundle).filter((file) => /\.(?:css|js|woff2)$/.test(file)),
          ]),
        ];
        const hash = createHash('sha256')
          .update(worker)
          .update(JSON.stringify(assets))
          .update(readFileSync('index.html'));
        for (const file of staticFiles) hash.update(readFileSync('public/' + file));
        const header = `const revision = '${hash.digest('hex').slice(0, 16)}', assets = ${JSON.stringify(assets)};\n`;
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: header + worker });
      },
    },
  ],
  // Only explicitly public configuration may reach the client.
  envPrefix: [
    'VITE_FIREBASE_',
    'VITE_APP_ID',
    'VITE_SENDER_ID',
    'VITE_MEASURE_ID',
    'VITE_HOME_API',
    'VITE_YT_API_BASE',
    'VITE_PAY_API',
  ],
  // Keep the database SDK cacheable across changes to the signed-in player.
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/@firebase/webchannel-wrapper/')) return 'webchannel';
          if (id.includes('/node_modules/@firebase/firestore/')) return 'firestore';
          if (id.includes('/node_modules/@firebase/app/')) return 'firebase-core';
        },
      },
    },
  },
  server: {
    proxy: {
      // Dev only: JioSaavn's home feed has no CORS headers, so Vite fetches it on the browser's behalf.
      '/saavn-launch': {
        target: 'https://www.jiosaavn.com',
        changeOrigin: true,
        rewrite: (p) =>
          '/api.php?__call=webapi.getLaunchData&api_version=4&_format=json&_marker=0&ctx=web6dot0&' +
          (p.split('?')[1] || ''),
        configure: (proxy) =>
          proxy.on('proxyReq', (pReq) => {
            const langs = new URLSearchParams(pReq.path.split('?')[1]).get('languages') || 'hindi,english';
            pReq.setHeader('Cookie', `L=${encodeURIComponent(langs)}`);
            pReq.setHeader('User-Agent', 'Mozilla/5.0');
          }),
      },
    },
  },
});
