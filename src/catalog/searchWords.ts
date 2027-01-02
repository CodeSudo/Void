import { fold } from '../library/library';

// The nine Indic Unicode blocks from Devanagari through Malayalam share
// positions for most consonants, vowel signs and the virama. This is a
// search spelling, not a phonetic transcription of regional pronunciation.
const consonants =
  'k kh g gh ng ch chh j jh ny t th d dh n t th d dh n n p ph b bh m y r r l l zh v sh sh s h'.split(' ');
const independent = 'a a i i u u ri l e e e ai o o o au'.split(' ');
const signs = 'a i i u u ri ri e e e ai o o o au'.split(' ');
const extra: Record<number, string> = {
  0x58: 'q',
  0x59: 'kh',
  0x5a: 'g',
  0x5b: 'z',
  0x5c: 'r',
  0x5d: 'rh',
  0x5e: 'f',
  0x5f: 'y',
};
const indic = /[\u0900-\u0d7f]/;
export function romanize(value: string) {
  if (!indic.test(value)) return value;
  const chars = Array.from(value.normalize('NFC').replace(/[\u200c\u200d]/g, ''));
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i],
      code = c.charCodeAt(0);
    if (!indic.test(c)) {
      out += c;
      continue;
    }
    const k = code % 128;
    if (k >= 5 && k <= 0x14) {
      out += independent[k - 5];
      continue;
    }
    if (k === 1 || k === 2) {
      out += code >= 0xb80 ? 'm' : 'n';
      continue;
    }
    if (k === 3) {
      out += 'h';
      continue;
    }
    if (code === 0x9ce) {
      out += 't';
      continue;
    }
    if (code === 0xa70) {
      out += 'n';
      continue;
    }
    if (code >= 0xd7a) {
      out += ['n', 'n', 'r', 'l', 'l', 'k'][code - 0xd7a];
      continue;
    }
    const base = code - k;
    const letter = consonants[k - 0x15] || (code < 0xb00 && extra[k]);
    if (!letter) {
      out += c;
      continue;
    }
    const next = () => chars[i + 1]?.charCodeAt(0) - base;
    const dotted = next() === 0x3c;
    if (dotted) i++;
    out += dotted && k === 0x1c ? 'z' : dotted && k === 0x2b ? 'f' : letter;
    const mark = next();
    if (mark === 0x4d) i++;
    else if (mark >= 0x3e && mark <= 0x4c) {
      out += signs[mark - 0x3e];
      i++;
    } else if ((mark >= 0 && mark <= 0x7f) || code >= 0xb80) out += 'a';
  }
  return out
    .replace(/\bsinh\b/gi, 'singh')
    .replace(/\s+/g, ' ')
    .trim();
}
export function alternateSpelling(term: string) {
  if (!indic.test(term)) return '';
  const value = romanize(term);
  return value !== term && /[a-z]/i.test(value) ? value : '';
}
export const searchKey = (term: string) =>
  fold(romanize(term))
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
const sound = (key: string) =>
  key
    .replace(/aa+/g, 'a')
    .replace(/ee+/g, 'i')
    .replace(/oo+/g, 'u')
    .replace(/w/g, 'v')
    .replace(/ph/g, 'f')
    .replace(/\s/g, '');

// Bounded edit distance with adjacent transpositions. Keep common short
// words exact and stop scanning unlikely matches early.
function close(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit || a[0] !== b[0]) return false;
  let before: number[] = [],
    prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = Math.min(row[j], before[j - 2] + 1);
      best = Math.min(best, row[j]);
    }
    if (best > limit) return false;
    before = prev;
    prev = row;
  }
  return prev[b.length] <= limit;
}
export function relevance(query: string, key: string) {
  if (!query || !key) return 0;
  if (query === key) return 5;
  if (key.startsWith(query)) return 4;
  if (key.includes(' ' + query)) return 3;
  if (query.length < 3 || query.length > 60) return 0;
  const a = sound(query),
    b = sound(key);
  if (a === b || b.startsWith(a)) return 2;
  if (a.length >= 4 && close(a, b, a.length >= 8 ? 2 : 1)) return 1;
  return 0;
}
