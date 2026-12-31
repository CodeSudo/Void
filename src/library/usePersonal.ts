import { useState, useEffect, useMemo, useCallback } from 'react';
import { type Track, isTrack } from '../domain/music';
import { trackKey } from '../domain/tracks';
import { trimSong } from '../domain/userdata';
import { isRule } from './discovery';
import { readList, readSetting, writeSetting } from './library';

function useList<T>(key: string, valid: (item: unknown) => item is T) {
  const [items, set] = useState(() => readList(key, valid));
  useEffect(() => writeSetting(key, JSON.stringify(items)), [items, key]);
  return [items, set] as const;
}
export function usePersonal(uid: string) {
  const [hidden, setHidden] = useList('void_hidden_' + uid, isTrack);
  const [pinned, setPinned] = useList('void_pinned_' + uid, isTrack);
  const [pinnedLists, setPinnedLists] = useList(
    'void_pin_lists_' + uid,
    (v): v is string => typeof v === 'string',
  );
  const [rules, setRules] = useList('void_rules_' + uid, isRule);
  const [autoplay, setAutoplay] = useState(() => readSetting('void_auto_' + uid) === 'on');
  const blocked = useMemo(() => new Set(hidden.map(trackKey)), [hidden]);
  const visible = useCallback((song: Track) => !blocked.has(trackKey(song)), [blocked]);
  const toggle = (songs: Track[], song: Track) =>
    songs.some((item) => trackKey(item) === trackKey(song))
      ? songs.filter((item) => trackKey(item) !== trackKey(song))
      : [trimSong(song), ...songs];
  return {
    hidden,
    pinned,
    pinnedLists,
    rules,
    setRules,
    autoplay,
    toggleAuto: () => {
      writeSetting('void_auto_' + uid, autoplay ? 'off' : 'on');
      setAutoplay(!autoplay);
    },
    visible,
    toggleHidden: (song: Track) => setHidden((items) => toggle(items, song)),
    togglePin: (song: Track) => setPinned((items) => toggle(items, song)),
    toggleList: (id: string) =>
      setPinnedLists((items) => (items.includes(id) ? items.filter((x) => x !== id) : [id, ...items])),
  };
}
export type Personal = ReturnType<typeof usePersonal>;
