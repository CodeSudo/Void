export type ThemeMode = 'dark' | 'light' | 'system';
export const accents = {
  blue: '#354ecf',
  coral: '#fe785f',
  mint: '#a0e8d4',
  lavender: '#bba9f5',
};

export function foreground(value: string) {
  const channels = value
    .slice(1)
    .match(/../g)!
    .map((hex) => {
      const c = parseInt(hex, 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return luminance > 0.179 ? '#000000' : '#ffffff';
}

export function palette(preference: ThemeMode, accent: string, systemDark: boolean) {
  const color = Object.hasOwn(accents, accent)
    ? accents[accent as keyof typeof accents]
    : /^#[a-f0-9]{6}$/i.test(accent)
      ? accent
      : accents.blue;
  return {
    mode: preference === 'dark' || (preference === 'system' && systemDark) ? 'dark' : 'light',
    color,
    rgb: color
      .slice(1)
      .match(/../g)!
      .map((v) => parseInt(v, 16))
      .join(' '),
    text: foreground(color),
  };
}
