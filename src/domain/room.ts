import { isRecord } from './music';
import { validRef, type SongRef } from './invites';
import { SPEEDS } from '../player/controls';

export type Broadcast = SongRef & { playing: boolean; position: number; speed: number; updatedAt: number };
export const roomLifetime = 120000;
export function parseBroadcast(data: unknown, now = Date.now()): Broadcast | null {
  if (
    !isRecord(data) ||
    !validRef(data) ||
    typeof data.playing !== 'boolean' ||
    typeof data.speed !== 'number' ||
    !SPEEDS.includes(data.speed) ||
    typeof data.position !== 'number' ||
    !Number.isFinite(data.position) ||
    data.position < 0 ||
    data.position > 86400
  )
    return null;
  const time = data.updatedAt;
  const updatedAt = isRecord(time) && typeof time.toMillis === 'function' ? time.toMillis() : time;
  if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt) || now - updatedAt >= roomLifetime) return null;
  const { id, name, source, position, speed, playing } = data;
  return { id, name, source, position, speed, playing, updatedAt };
}
export function positionAt(event: Broadcast, duration: number, now = Date.now()) {
  const elapsed = event.playing ? Math.max(0, now - event.updatedAt) / 1000 : 0;
  const position = event.position + elapsed * event.speed;
  return duration > 0 ? Math.min(position, Math.max(0, duration - 0.1)) : position;
}
