import { useEffect, useLayoutEffect, useState } from 'react';
import { readSetting, writeSetting } from '../library/library';
import { accents, palette, type ThemeMode } from './themeColors';

export function useAppearance() {
  const [mode, setMode] = useState<ThemeMode>(() => {
    const v = readSetting('void_theme');
    return v === 'dark' || v === 'light' || v === 'system' ? v : 'system';
  });
  const [accent, setAccent] = useState(() => readSetting('void_accent') || 'blue');
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const change = (e: MediaQueryListEvent) => setDark(e.matches);
    media.addEventListener?.('change', change);
    return () => media.removeEventListener?.('change', change);
  }, []);
  const selected = palette(mode, accent, dark);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = selected.mode;
    root.style.setProperty('--ar', selected.rgb);
    root.style.setProperty('--on-accent', selected.text);
    root.style.setProperty('--accent', selected.color);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', selected.mode === 'dark' ? '#141724' : '#f5f1e6');
    writeSetting('void_theme', mode);
    writeSetting('void_accent', accent);
  }, [mode, accent, selected.mode]);
  return { mode, setMode, accent, setAccent, color: selected.color };
}

export function Appearance({ theme }: { theme: ReturnType<typeof useAppearance> }) {
  return (
    <section>
      <h2>Appearance</h2>
      <div className="set-row">
        <span>Theme</span>
        <div className="seg" role="group" aria-label="Theme">
          {(['light', 'dark', 'system'] as const).map((value) => (
            <button key={value} aria-pressed={theme.mode === value} onClick={() => theme.setMode(value)}>
              {value[0].toUpperCase() + value.slice(1)}
            </button>
          ))}
        </div>
      </div>
      <div className="set-row">
        <span>Accent color</span>
        <div className="chips">
          {Object.entries(accents).map(([key, value]) => (
            <button
              key={key}
              className={'sw' + (theme.accent === key ? ' on' : '')}
              style={{ '--c': value }}
              aria-label={key}
              aria-pressed={theme.accent === key}
              onClick={() => theme.setAccent(key)}
            />
          ))}
          <label className="custom-color">
            Custom
            <input
              type="color"
              aria-label="Custom accent"
              value={theme.color}
              onChange={(event) => theme.setAccent(event.target.value)}
            />
          </label>
        </div>
      </div>
    </section>
  );
}
