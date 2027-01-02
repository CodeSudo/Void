import { APIs } from './api';
import { resolveRecording } from './providers';
import type { SongRef } from '../domain/invites';

// Invite URLs carry an identity, never a media URL.
export function readSong(ref: SongRef, signal: AbortSignal) {
  return resolveRecording(APIs, ref, signal);
}
