import { isRecord } from '../domain/music';

// The ad rules: what ads exist, which one to show, and when one is due. No network, no tracking, no third-party scripts.
//
// Ads come from public/ads.json (edit it any time, no rebuild needed for the app logic):
// { "everySongs": 5, "ads": [ { "id": "unique-id", "brand": "Sponsor", "title": "Headline", "body": "A sentence or two.",
//   "image": "https://…/banner.jpg", "alt": "Describe the image", "cta": "Learn more", "url": "https://sponsor.example",
//   "duration": 15, "skipAfter": 5, "weight": 1 } ] }
// With no ads listed, no ads are shown.

export const AD_EVERY = 5;
const clip = (s: unknown, n: number) =>
  String(s ?? '')
    .trim()
    .slice(0, n);
const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

// Only plain http(s) URLs are allowed; anything else (javascript:, data:, relative) is dropped
export function safeLink(url: unknown) {
  try {
    const u = new URL(String(url));
    return u.protocol === 'https:' || u.protocol === 'http:' ? { href: u.href } : null;
  } catch {
    return null;
  }
}

export function sanitizeAd(raw: unknown) {
  if (!isRecord(raw) || !raw.id || !raw.title) return null;
  const duration = num(raw.duration, 5, 30, 15);
  const image = safeLink(raw.image)?.href || '';
  const link = safeLink(raw.url);
  return {
    id: clip(raw.id, 60),
    brand: clip(raw.brand, 40),
    title: clip(raw.title, 80),
    body: clip(raw.body, 200),
    image,
    alt: clip(raw.alt, 100),
    cta: link ? clip(raw.cta, 24) || 'Learn more' : '',
    url: link ? link.href : '',
    duration,
    skipAfter: num(raw.skipAfter, 0, duration, Math.min(5, duration)),
    weight: num(raw.weight, 0, 100, 1),
  };
}

export type Ad = NonNullable<ReturnType<typeof sanitizeAd>>;
export function normalizeConfig(value: unknown) {
  const json = isRecord(value) ? value : {};
  const ads = (Array.isArray(json?.ads) ? json.ads : [])
    .map(sanitizeAd)
    .filter((a): a is Ad => !!a && a.weight > 0);
  return { every: Math.round(num(json?.everySongs, 1, 50, AD_EVERY)), ads };
}

export async function loadAds(url: string, fetchFn = fetch) {
  try {
    const r = await fetchFn(url, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return normalizeConfig(await r.json());
  } catch {
    return normalizeConfig(null);
  } // missing, offline or malformed: no ads
}

// Weighted pick that avoids repeating the last ad when there is a choice
export function pickAd(ads: Ad[], lastId: string | null, rand = Math.random): Ad | undefined {
  const alternatives = ads.filter((ad) => ad.id !== lastId);
  const pool = alternatives.length ? alternatives : ads;
  let r = rand() * pool.reduce((t, a) => t + a.weight, 0);
  for (const a of pool) {
    r -= a.weight;
    if (r < 0) return a;
  }
  return pool[pool.length - 1];
}

// Counts songs that were really listened to; an ad is due once `every` of them have gone by. Survives reloads.
export function createAdGate(key: string, { every = AD_EVERY, store }: { every?: number; store?: Storage } = {}) {
  let n = 0,
    limit = every;
  try {
    n = Math.max(0, parseInt((store ?? localStorage).getItem(key) || '', 10) || 0);
  } catch {
    /* storage disabled */
  }
  const save = () => {
    try {
      (store ?? localStorage).setItem(key, String(n));
    } catch {
      /* storage full or blocked */
    }
  };
  return {
    bump() {
      n += 1;
      save();
      return n;
    },
    due: () => n >= limit,
    reset() {
      n = 0;
      save();
    },
    setEvery(v: number) {
      limit = v;
    },
    get count() {
      return n;
    },
  };
}
