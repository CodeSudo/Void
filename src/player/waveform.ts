// The look of a song's waveform. We don't decode the audio, so the bar heights are a decorative shape that is
// the same every time for the same song (seeded by its id); only the progress drawn over it is real.

export function waveBars(seed: string | number | undefined, n = 64) {
  let h = 2166136261;
  for (const c of String(seed)) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  const rnd = () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 10000) / 10000;
  };
  return Array.from({ length: n }, (_, i) => {
    const swell = 0.45 + 0.55 * Math.pow(Math.sin(((i + 0.5) / n) * Math.PI), 0.7); // louder in the middle, like a real track
    const spike = rnd() < 0.18 ? 1 : 0.35 + 0.65 * rnd();
    return Math.round(Math.min(1, Math.max(0.12, swell * spike)) * 100) / 100;
  });
}

// How many bars are "played" for a position in the song
export const playedBars = (progress: number, duration: number, n: number) => {
  const done = progress / duration;
  return duration > 0 && Number.isFinite(done) ? Math.round(Math.min(1, Math.max(0, done)) * n) : 0;
};
