import type { Playlist } from '../domain/music';

export interface PlaylistProfile {
  name: string;
  description: string;
  color: string;
  cover: string;
}
export const COVER_LIMIT = 100_000;
export function profileFields(data: Record<string, unknown>) {
  const { cover, description, color } = data;
  return {
    ...(typeof cover === 'string' &&
    cover.length <= COVER_LIMIT &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(cover)
      ? { image: cover }
      : {}),
    ...(typeof description === 'string' && description.trim() ? { description: description.slice(0, 300) } : {}),
    ...(typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color) ? { color } : {}),
  };
}
export function playlistProfile(list: Playlist): PlaylistProfile {
  return {
    name: list.name,
    description: list.description ?? '',
    color: list.color ?? '',
    cover: typeof list.image === 'string' ? list.image : '',
  };
}

// Store a bounded, square JPEG on the playlist. Re-encoding strips EXIF
// metadata and keeps private cover uploads off third-party image hosts.
export async function coverData(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw Error('Choose a JPEG, PNG or WebP up to 8 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 384;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('This browser cannot resize images.');
    const edge = Math.min(bitmap.width, bitmap.height);
    ctx.drawImage(bitmap, (bitmap.width - edge) / 2, (bitmap.height - edge) / 2, edge, edge, 0, 0, 384, 384);
    for (const q of [0.84, 0.68, 0.48, 0.32]) {
      const url = canvas.toDataURL('image/jpeg', q);
      if (url.length <= COVER_LIMIT && url.startsWith('data:image/jpeg;base64,')) return url;
    }
    throw Error('Try a smaller image.');
  } finally {
    bitmap.close();
  }
}
