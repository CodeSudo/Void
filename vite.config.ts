import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { catalogServer } from './server/dev';

export default defineConfig({
  plugins: [react(), catalogServer()],
  // Legacy provider variables must remain inaccessible even on an older deployment.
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
