import { getDesc, getName, decode, formatTime } from '../domain/display';
import { type Track } from '../domain/music';
import { playableTime } from '../domain/tracks';
import { type Stats, topOf } from '../domain/userdata';

export type CardContent = { title: string; subtitle: string; label: string; detail: string; ranking?: string[] };
export const palettes = {
  Citrus: ['#fcdd61', '#22152d', '#fe7a52', '#934ac2', '#fff6ce'],
  Tide: ['#99e5d6', '#102635', '#18afa5', '#2733a4', '#fff6c4'],
  Dusk: ['#1e193e', '#fff6e3', '#d49bf6', '#f26d89', '#fce39e'],
} as const;
export const songCard = (song: Track): CardContent => ({
  label: 'NOW PLAYING',
  title: getName(song),
  subtitle: getDesc(song) || 'Music on Void',
  detail:
    [song.language, song.year, playableTime(song) ? formatTime(playableTime(song)) : null]
      .filter(Boolean)
      .join('  /  ') || 'ONE TRACK',
});
export const statsCard = (label: string, stats: Stats): CardContent => ({
  label: 'MY LISTENING',
  title: Math.round(stats.seconds / 60).toLocaleString() + ' min',
  subtitle: stats.plays.toLocaleString() + (stats.plays === 1 ? ' play' : ' plays'),
  detail: label,
  ranking: topOf(stats.songs, 3).map((s) => decode(s.name)),
});

// Everything is drawn locally, so the export works without remote artwork or a proxy.
export function drawCard(canvas: HTMLCanvasElement, content: CardContent, theme: keyof typeof palettes) {
  const [paper, ink, pop, deep, light] = palettes[theme];
  canvas.width = 1080;
  canvas.height = 1350;
  const g = canvas.getContext('2d');
  if (!g) throw Error('Canvas unavailable');
  const font = (size: number, weight = 800) => {
    g.font = weight + ' ' + size + 'px Arial, sans-serif';
  };
  const print = (value: string, x: number, y: number, width: number, size: number, min: number, weight = 800) => {
    const chars = Array.from(value.slice(0, 500));
    font(size, weight);
    while (size > min && g.measureText(chars.join('')).width > width) font((size -= 2), weight);
    const n = chars.length;
    if (g.measureText(chars.join('')).width > width)
      while (chars.length && g.measureText(chars.join('') + '…').width > width) chars.pop();
    g.fillText(chars.join('') + (chars.length < n ? '…' : ''), x, y);
  };
  const disc = (x: number, y: number, r: number, color: string) => {
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    g.fillStyle = color;
    g.fill();
  };
  g.fillStyle = paper;
  g.fillRect(0, 0, 1080, 1350);
  g.fillStyle = ink;
  font(58, 900);
  g.fillText('VOID', 74, 110);
  g.textAlign = 'right';
  font(30);
  g.fillText(content.label, 1006, 101);
  g.textAlign = 'left';
  const stats = !!content.ranking;
  const base = stats ? 632 : 870;
  g.save();
  g.beginPath();
  g.roundRect(70, 168, 940, base - 168, 52);
  g.clip();
  g.fillStyle = deep;
  g.fillRect(70, 168, 940, base);
  const seed = Array.from(content.title).reduce((v, c) => (v * 31 + c.charCodeAt(0)) % 997, 1);
  const cx = 570 + (seed % 178),
    cy = stats ? 388 : 508,
    r = stats ? 205 : 304;
  disc(192, base - 47, r + 140, pop);
  for (let i = 0; i < 12; i++) {
    g.strokeStyle = light;
    g.lineWidth = 6;
    g.beginPath();
    g.arc(35, 214, 235 + i * 26, 0, Math.PI * 2);
    g.stroke();
  }
  g.save();
  g.translate(cx, cy);
  g.rotate(((seed % 20) - 10) * 0.05);
  disc(0, 0, r, '#16142b');
  for (let i = 0; i < 17; i++) {
    g.strokeStyle = i % 5 === 0 ? pop : '#504465';
    g.lineWidth = i % 5 === 0 ? 3 : 2;
    g.beginPath();
    g.arc(0, 0, r * (0.4 + 0.033 * i), 0, 2 * Math.PI);
    g.stroke();
  }
  disc(0, 0, r * 0.35, light);
  disc(0, 0, r * 0.25, pop);
  disc(0, 0, r * 0.061, '#16142b');
  g.restore();
  g.restore();
  g.fillStyle = ink;
  font(66);
  if (!stats && g.measureText(content.title).width > 942) {
    const words = content.title.split(/\s+/);
    const chars = Array.from(content.title);
    let first = '',
      second = '';
    if (words.length > 1) {
      const mid = content.title.length / 2;
      let i = 1;
      while (
        i + 1 < words.length &&
        Math.abs(words.slice(0, i + 1).join(' ').length - mid) < Math.abs(words.slice(0, i).join(' ').length - mid)
      )
        i++;
      first = words.slice(0, i).join(' ');
      second = words.slice(i).join(' ');
    } else {
      first = chars.slice(0, Math.ceil(chars.length / 2)).join('');
      second = chars.slice(Math.ceil(chars.length / 2)).join('');
    }
    print(first, 69, base + 94, 942, 82, 46);
    print(second, 69, base + 182, 942, 82, 46);
    print(content.subtitle, 73, base + 265, 932, 49, 32, 600);
  } else {
    print(content.title, 69, base + 142, 942, 123, 54);
    print(content.subtitle, 73, base + 220, 932, 54, 36, 600);
  }
  if (content.ranking) {
    content.ranking.forEach((title, i) => {
      font(31);
      g.fillText('0' + (i + 1), 77, 956 + i * 83);
      print(title, 167, 958 + i * 83, 828, 52, 33, 700);
    });
  }
  g.fillRect(74, 1205, 932, 3);
  print(content.detail, 74, 1282, 740, 36, 26, 700);
  for (let i = 0; i < 16; i++) {
    const h = 10 + Math.abs(Math.sin(seed + i * 0.8)) * 48;
    g.fillRect(842 + i * 10, 1268 - h / 2, 6, h);
  }
}
