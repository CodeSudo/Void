import { type Track } from '../domain/music';
import { APIs } from './api';
import { getDesc } from '../domain/display';
import { unavailable, preview } from '../domain/tracks';

export const sourceName = (song: Track) => APIs[song?.source || 'saavn']?.name || '';
export const trackNote = (song: Track) => (unavailable(song) ? 'Unavailable' : preview(song) ? 'Preview' : '');
export const subtitle = (song: Track) =>
  [trackNote(song), getDesc(song) || sourceName(song)].filter(Boolean).join(' · ');
