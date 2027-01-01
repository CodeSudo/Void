import { useState, useEffect } from 'react';
import { readSetting, writeSetting } from './library';

// The signed-in app is keyed by account. Match pinned songs and smart playlists.
export function usePreference<T>(key: string, parse: (value: unknown) => T) {
  const [value, setValue] = useState(() => {
    try {
      return parse(JSON.parse(readSetting(key) || 'null'));
    } catch {
      return parse(null);
    }
  });
  useEffect(() => writeSetting(key, JSON.stringify(value)), [key, value]);
  return [value, setValue] as const;
}
