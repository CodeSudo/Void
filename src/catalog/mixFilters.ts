import { albumOf, creditsOf } from '../domain/metadata';
import type { Track } from '../domain/music';
import { fold } from '../library/library';
import { LANGS } from './languages';
import { recording, versionLabels } from './versions';

export const blankFilters = {
  singer: '',
  composer: '',
  movie: '',
  language: '',
  decade: '',
  mood: '',
  version: '',
};
export type MixFilters = typeof blankFilters;
export const decades = Array.from({ length: 10 }, (_, i) => String(2020 - i * 10));
export const moods = {
  Romantic: /\b(romantic|romance|love)\b/i,
  Chill: /\b(chill|calm|relaxing)\b/i,
  Party: /\b(party|dance)\b/i,
  Sad: /\b(sad|heartbreak)\b/i,
  Workout: /\b(workout|gym)\b/i,
  Retro: /\bretro\b/i,
};
export const noRemix = 'Without remixes';

export function parsePrompt(value: string): MixFilters {
  const text = value.trim().replace(/\s+/g, ' ');
  const decade = text.match(/\b((?:19|20)?\d0)['’]?s\b/i)?.[1];
  const filters = { ...blankFilters };
  if (decade) {
    const year = decade.length === 4 ? decade : (Number(decade) <= 20 ? '20' : '19') + decade;
    if (decades.includes(year)) filters.decade = year;
  }
  filters.language = LANGS.find((lang) => new RegExp('\\b' + lang + '\\b', 'i').test(text)) || '';
  filters.mood = Object.entries(moods).find(([, re]) => re.test(text))?.[0] || '';
  filters.version = /\b(?:no|without|exclude|excluding|skip)\s+remix(?:es)?\b/i.test(text)
    ? noRemix
    : versionLabels.find((label) => new RegExp('\\b' + label + '(?:es)?\\b', 'i').test(text)) ||
      (/\bacoustic\b/i.test(text) ? 'Unplugged' : '');
  // Keep names in the user's script and casing. Each cue ends the previous credit.
  const parts = text.split(/\b(composed by|music by|sung by|by|from|without|excluding|exclude|skip|no|in)\s+/i);
  for (let i = 1; i < parts.length; i += 2) {
    const cue = parts[i].toLowerCase();
    const name = parts[i + 1]
      .replace(/^(?:the )?(?:movie|film|album)\s+/i, '')
      .replace(/(?:\s+and)?[\s,.;!?]+$/, '')
      .trim()
      .slice(0, 80);
    if (cue === 'from' && !/^(?:the )?(?:19|20)?\d0['’]?s\b/i.test(name)) filters.movie = name;
    if (cue === 'sung by' || cue === 'by') filters.singer = name;
    if (cue === 'composed by' || cue === 'music by') filters.composer = name;
  }
  return filters;
}

export function mixTitle(filters: MixFilters, keywords: string) {
  const { decade, language, mood, singer, composer, movie, version } = filters;
  return [keywords, decade && decade + 's', language, mood, singer, composer, movie, version]
    .filter(Boolean)
    .join(' · ');
}

export function mixQuery(f: MixFilters, keywords: string) {
  // Keep provider searches narrow and verify structured fields locally.
  const focus = keywords || f.movie || f.singer || f.composer;
  const context = [f.language, f.decade && f.decade + 's', f.mood, 'songs'];
  const style = f.version && ![noRemix, 'Original'].includes(f.version) ? f.version : '';
  return (focus ? [focus, f.mood, style] : [style, ...context]).filter(Boolean).join(' ').slice(0, 200);
}

const simple = (value: string) =>
  fold(value)
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .replace(/\b(?:[a-z] ){1,3}[a-z]\b/g, (initials) => initials.replaceAll(' ', ''))
    .trim();
const matches = (actual: string, wanted: string) => {
  const term = simple(wanted);
  return !!term && (' ' + simple(actual) + ' ').includes(' ' + term + ' ');
};

export function matchesFilters(song: Track, f: MixFilters) {
  if (f.language && fold(song.language).trim() !== f.language) return false;
  if (f.decade && Math.floor(Number(song.year) / 10) !== Number(f.decade) / 10) return false;
  if (f.movie && !matches(albumOf(song)?.name || '', f.movie)) return false;
  if (f.version) {
    const { version } = recording(song.name);
    if (f.version === noRemix ? version === 'Remix' : version !== f.version) return false;
  }
  if (f.singer || f.composer) {
    const people = creditsOf(song, true);
    if (
      f.singer &&
      !people.some(
        (p) =>
          /^(?:singer|artist|primary(?:_artists?)?|featured|vocalist|playback singer)$/i.test(p.role) &&
          matches(p.name, f.singer),
      )
    )
      return false;
    if (
      f.composer &&
      !people.some(
        (p) =>
          /^(?:composer(?:_lyricist)?|music(?:[ _]director)?|music[ _]composer|composer[ _]music)$/i.test(
            p.role,
          ) && matches(p.name, f.composer),
      )
    )
      return false;
  }
  // Mood comes from the provider query or a matching playlist, never a guessed per-song tag.
  return true;
}
