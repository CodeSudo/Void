import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

async function authenticate(token) {
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID;
  if (!projectId) throw Error('Missing project');
  const name = 'void-lyrics';
  const app = getApps().find((a) => a.name === name) ?? initializeApp({ projectId }, name);
  return (await getAuth(app).verifyIdToken(token)).uid;
}

// Search the licensed index for song identities only. Keep credentials and
// upstream diagnostics on this server. Never proxy arbitrary URLs or response bodies.
export function lyricSearch({
  verify = authenticate,
  request = fetch,
  apiKey = process.env.MUSIXMATCH_API_KEY,
} = {}) {
  const requests = new Map();
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).end();
    }
    if (!apiKey) return res.status(200).json({ available: false, tracks: [] });
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1];
    if (!token) return res.status(401).end();
    const phrase = typeof req.body?.phrase === 'string' ? req.body.phrase.trim() : '';
    if (phrase.length < 4 || phrase.length > 160 || !/[\p{L}\p{N}]/u.test(phrase)) return res.status(400).end();
    let uid;
    try {
      uid = await verify(token);
    } catch {
      return res.status(401).end();
    }
    if (!uid) return res.status(401).end();
    // Best-effort per-instance burst protection for the upstream quota.
    const now = Date.now();
    if (requests.size > 500) for (const [id, row] of requests) if (row.until <= now) requests.delete(id);
    const rate = requests.get(uid);
    if (!rate || rate.until <= now) requests.set(uid, { until: now + 60000, count: 1 });
    else if (++rate.count > 12) return res.status(429).end();
    try {
      const params = new URLSearchParams({ q_lyrics: phrase, format: 'json', page_size: '8', apikey: apiKey });
      const response = await request('https://api.musixmatch.com/ws/1.1/track.search?' + params, {
        signal: AbortSignal.timeout(6000),
        redirect: 'error',
      });
      if (!response.ok) return res.status(502).end();
      const { message } = await response.json();
      const list = message?.body?.track_list;
      if (message?.header?.status_code !== 200 || !Array.isArray(list)) return res.status(502).end();
      const tracks = list.slice(0, 8).flatMap((row) => {
        const name = row?.track?.track_name,
          artist = row?.track?.artist_name;
        if (typeof name !== 'string' || typeof artist !== 'string' || !name.trim() || !artist.trim()) return [];
        return [{ name: name.trim().slice(0, 180), artist: artist.trim().slice(0, 140) }];
      });
      return res.status(200).json({ available: true, tracks });
    } catch {
      return res.status(502).end();
    }
  };
}
export default lyricSearch();
