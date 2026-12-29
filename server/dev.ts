import { loadEnv, type Plugin } from 'vite';
import { createCatalogHandler } from './catalog.js';

// Run the same handler for the Vite development server. These values stay in Node.
export function catalogServer(): Plugin {
  return {
    name: 'void-catalog',
    apply: 'serve',
    configureServer(server) {
      const { mode, envDir } = server.config;
      const env = loadEnv(mode, envDir, ['VITE_FIREBASE_PROJECT_ID', 'SOUNDCLOUD_', 'QOBUZ_']);
      const handle = createCatalogHandler(env);
      server.middlewares.use(async (req, res, next) => {
        const path = req.url || '';
        if (path.split('?')[0] !== '/api/catalog') return next();
        try {
          const request = new Request('http://localhost' + path, {
            method: req.method,
            headers: { Authorization: req.headers.authorization || '' },
          });
          const response = await handle(request);
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(await response.text());
        } catch {
          res.statusCode = 500;
          res.end();
        }
      });
    },
  };
}
