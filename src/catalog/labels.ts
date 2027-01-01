import { type Track } from '../domain/music';
import { getDesc } from '../domain/display';
import { unavailable } from '../domain/tracks';

export const trackNote = (song: Track) => (unavailable(song) ? 'Unavailable' : '');
export const subtitle = (song: Track) => [trackNote(song), getDesc(song) || 'Song'].filter(Boolean).join(' · ');
