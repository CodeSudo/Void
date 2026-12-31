import { QUALITIES, network } from '../domain/quality';
import { useEffect, useRef, useState, useReducer } from 'react';
import toast from 'react-hot-toast';
import type { User } from 'firebase/auth';
import type { Track, Repeat } from '../domain/music';
import type { Stats } from '../domain/userdata';
import { clearResume, saveResume, loadResume } from '../domain/userdata';
import { getName } from '../domain/display';
import { APIs } from '../catalog/api';
import { attachStream } from './soundCloudStream';
import { audioSource, playableTime, sameTrack, unavailable, preview } from '../domain/tracks';
import { readSetting, writeSetting } from '../library/library';
import { createEq, fadeVolume, cancelFade, EQ_PRESETS } from './audioFx';
import { useHandoff } from './useHandoff';
import { useListeningStats } from './useListeningStats';
import { useMediaSession } from './useMediaSession';
import { useAdBreak } from './useAdBreak';
import { usePlaybackControls } from './usePlaybackControls';
import { useYouTubePlayer } from './useYouTubePlayer';
import { emptyQueue, queueReducer } from './queue';

type PlayOptions = { fromRoom?: boolean; resumeAt?: number; afterAd?: boolean; fade?: boolean };
type PlayRequest = { list: Track[]; idx: number; opts: PlayOptions };
type Engine = ReturnType<typeof createEq>;
type PlayerElement = HTMLAudioElement & { __bound?: boolean };
interface PlayerOptions {
  user: User;
  active: React.MutableRefObject<boolean>;
  addToHistory(song: Track): void;
  stats: Stats | null;
  setStats: React.Dispatch<React.SetStateAction<Stats | null>>;
  privateMode: boolean;
  following: boolean;
  detachGuest(): void;
  autoplay: boolean;
  recommend(seed: Track, skip: Track[]): Track[];
  onEmpty(): void;
}
export { QUALITIES } from '../domain/quality';
const randomOther = (n: number, cur: number) => {
  if (n < 2) return 0;
  let r;
  do {
    r = Math.floor(Math.random() * n);
  } while (r === cur);
  return r;
};

function useAudioElement() {
  const [element] = useState(() => new Audio());
  return useRef<PlayerElement>(element);
}

export function usePlayer({
  user,
  active,
  addToHistory,
  stats,
  setStats,
  onEmpty,
  privateMode,
  following,
  detachGuest,
  autoplay,
  recommend,
}: PlayerOptions) {
  // Standard HTML5 Player Refs
  const audioRef = useAudioElement();
  const preloaderRef = useAudioElement();
  const altAudioRef = useAudioElement();

  const playbackRequest = useRef(0);
  const soundCloud = useRef<AbortController | null>(null);
  const disconnectStream = () => {
    soundCloud.current?.abort();
    soundCloud.current = null;
  };

  // Player State
  const [isPlaying, setIsPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [playError, setPlayError] = useState(false);
  const [{ queue, qIndex }, dispatch] = useReducer(queueReducer, emptyQueue);
  const currentSong = queue[qIndex] ?? null;
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);

  const [quality, setQuality] = useState(() => {
    const saved = readSetting('void_quality');
    return saved && QUALITIES.some(([key]) => key === saved) ? saved : '320kbps';
  });
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<Repeat>('none');

  const currentSongRef = useRef<Track | null>(null);
  useEffect(() => {
    currentSongRef.current = currentSong;
  }, [currentSong]);

  const onTrackEndRef = useRef(() => {});

  const { ytPlayerRef, ytReady, startVideo } = useYouTubePlayer({
    currentSong,
    currentSongRef,
    isPlaying,
    onTrackEndRef,
    setIsPlaying,
    setPlayError,
    setBuffering,
    setProgress,
    setDuration,
  });
  const { volume, speed, muted, sleepMin, applySleep, applySpeed, toggleMute, changeVol } = usePlaybackControls(
    audioRef,
    ytPlayerRef,
    setIsPlaying,
  );
  const ads = useAdBreak<PlayRequest>(user.uid, () => {
    ++playbackRequest.current;
    audioRef.current.pause();
    altAudioRef.current.pause();
    ytPlayerRef.current?.pauseVideo?.();
    setIsPlaying(false);
  });
  // --- HYBRID PLAYER LOGIC ---
  const playAudio = async (element: HTMLAudioElement, song?: Track) => {
    const request = playbackRequest.current;
    const current = () => active.current && request === playbackRequest.current && audioRef.current === element;
    setPlayError(false);
    setBuffering(true);
    try {
      await element.play();
      if (!current()) return;
      setBuffering(false);
      setIsPlaying(!element.paused);
      if (song && !element.paused) addToHistory(song);
    } catch (error) {
      if (!current()) return;
      setIsPlaying(false);
      setBuffering(false);
      if (!(error instanceof Error && error.name === 'AbortError')) setPlayError(true);
    }
  };

  const playSong = async (list: Track[], idx: number, opts: PlayOptions = {}) => {
    if (!active.current || !list?.[idx]) return;
    if (unavailable(list[idx])) return toast.error('No preview available for this track.');
    // Never queue an unplayable preview alongside selectable results.
    if (list.some(unavailable)) {
      idx = list.slice(0, idx).filter((song) => !unavailable(song)).length;
      list = list.filter((song) => !unavailable(song));
    }

    if (following && !opts.fromRoom && !opts.afterAd) detachGuest();
    if (!opts.afterAd && ads.defer({ list, idx, opts })) return;
    const request = ++playbackRequest.current;
    disconnectStream();
    setPlayError(false);
    dispatch({ type: 'select', queue: list, index: idx });
    const s = list[idx];
    const resumeAt =
      opts.resumeAt ?? (pendingLoad.current && sameTrack(s, currentSongRef.current) ? pendingSeek.current : 0);
    pendingLoad.current = false;
    pendingSeek.current = 0;
    if (opts.resumeAt != null || !sameTrack(s, currentSongRef.current)) {
      setProgress(resumeAt);
      setDuration(playableTime(s));
    }

    if (s.source === 'youtube') {
      audioRef.current.pause();
      if (!window.YT?.Player) {
        setIsPlaying(false);
        setPlayError(true);
        return;
      }
      addToHistory(s);

      startVideo(String(s.id), resumeAt);
      return;
    }

    if (ytPlayerRef.current && typeof ytPlayerRef.current.pauseVideo === 'function') {
      ytPlayerRef.current.pauseVideo();
    }

    if (s.source === 'soundcloud') {
      audioRef.current.pause();
      ensureElement(s);
      const element = audioRef.current;
      const controller = new AbortController();
      soundCloud.current = controller;
      const { signal } = controller;
      const isCurrent = () => !signal.aborted && active.current && request === playbackRequest.current;
      const failed = () => {
        if (!isCurrent()) return;
        disconnectStream();
        element.pause();
        setPlayError(true);
        setIsPlaying(false);
        setBuffering(false);
        toast.error('SoundCloud could not play this track.');
      };
      setIsPlaying(false);
      setBuffering(true);
      const notice = toast.loading('Loading SoundCloud stream…');
      try {
        const url = await APIs.soundcloud.getStreamUrl(s.id, signal);
        if (!isCurrent()) return;
        await attachStream(element, url, signal, failed);
        if (!isCurrent()) return;
        element.volume = volumeRef.current;
        if (resumeAt > 0) seekWhenReady(element, resumeAt);
        playAudio(element, s);
      } catch {
        failed();
      } finally {
        toast.dismiss(notice);
      }
      return;
    }
    const url = audioSource(s, quality)?.url || '';

    if (url) {
      // crossfade: the playing element keeps fading out while the other one takes over
      const fadeFrom =
        opts.fade && !audioRef.current.paused && audioRef.current.getAttribute('src') ? swapForCrossfade() : null;
      ensureElement(s);
      const el = audioRef.current;
      if (fadeFrom || el.src !== url || el.error) {
        el.src = url;
        el.volume = fadeFrom ? 0 : volumeRef.current;
      }
      if (opts.resumeAt != null || resumeAt > 0) seekWhenReady(el, resumeAt);
      playAudio(el, s);
      if (fadeFrom) startFades(fadeFrom, el);
    } else {
      audioRef.current.pause();
      setPlayError(true);
      setIsPlaying(false);
      toast.error('Audio unavailable');
    }
  };

  const handleQualityChange = (next: string) => {
    setQuality(next);
    writeSetting('void_quality', next);
    if (!currentSong || pendingLoad.current || (currentSong.source && currentSong.source !== 'saavn')) return;
    const source = audioSource(currentSong, next);
    if (!source) return;
    if (next !== 'Premium' && next !== 'Auto' && source.quality !== next) {
      toast(
        'That quality isn’t available for this song. Using ' +
          (source.quality || 'the provider default') +
          ' instead.',
      );
    }
    const element = audioRef.current;
    if (element.src === source.url || element.getAttribute('src') === source.url) return;
    const resume = !element.paused;
    const at = element.currentTime;
    ++playbackRequest.current;
    element.src = source.url;
    if (at > 0) seekWhenReady(element, at);
    if (resume) playAudio(element);
  };

  const [connectionChange, setConnectionChange] = useState(0);
  useEffect(() => {
    const connection = network();
    if (quality !== 'Auto' || !connection?.addEventListener) return;
    const refresh = () => {
      setConnectionChange((i) => i + 1);
      handleQualityChange('Auto');
    };
    connection.addEventListener('change', refresh);
    return () => connection.removeEventListener('change', refresh);
  }, [quality, currentSong]);

  // Send explicit commands to the engine. A second OS event can arrive before React has rendered the first.
  const requestPlayback = (playing: boolean, fromRoom = false) => {
    if (!currentSong || ads.isOpen()) return;
    if (!playing) {
      if (following && !fromRoom) detachGuest();
      if (currentSong.source === 'youtube') ytPlayerRef.current?.pauseVideo?.();
      else audioRef.current.pause();
      setIsPlaying(false);
      return;
    }
    if (pendingLoad.current || playError) {
      playSong(queue, qIndex, { fromRoom });
      return;
    }
    if (following && !fromRoom) detachGuest();
    if (currentSong.source === 'youtube') ytPlayerRef.current?.playVideo?.();
    else if (audioRef.current.paused) playAudio(audioRef.current);
  };
  const togglePlay = () => requestPlayback(!isPlaying || pendingLoad.current || playError);

  const toggleRepeat = () => {
    setRepeatMode((prev) => (prev === 'none' ? 'all' : prev === 'all' ? 'one' : 'none'));
    toast(repeatMode === 'none' ? 'Repeat All' : repeatMode === 'all' ? 'Repeat One' : 'Repeat Off');
  };

  const toggleShuffle = () => {
    setIsShuffle(!isShuffle);
    toast(!isShuffle ? 'Shuffle On' : 'Shuffle Off');
  };

  const [edits, setEdits] = useState<
    { queue: Track[]; index: number; position: number; playing: boolean; label: string }[]
  >([]);
  const remember = (label: string) => {
    if (!currentSong) return;
    const edit = { queue, index: qIndex, position: playbackSnapshot().position, playing: isPlaying, label };
    setEdits((old) => [edit, ...old].slice(0, 10));
  };
  const loadPaused = (list: Track[], index: number, position: number) => {
    if (!list[index]) return;
    ++playbackRequest.current;
    disconnectStream();
    audioRef.current.pause();
    altAudioRef.current.pause();
    ytPlayerRef.current?.pauseVideo?.();
    pendingLoad.current = true;
    pendingSeek.current = position;
    setProgress(position);
    setPlayError(false);
    setIsPlaying(false);
    setDuration(playableTime(list[index]));
    dispatch({ type: 'select', queue: list, index });
  };
  const undoQueue = (at = 0) => {
    const edit = edits[at];
    if (!edit || ads.isOpen()) return;
    setEdits(edits.slice(at + 1));
    if (sameTrack(currentSong, edit.queue[edit.index]))
      dispatch({ type: 'select', queue: edit.queue, index: edit.index });
    else if (edit.playing) playSong(edit.queue, edit.index, { resumeAt: edit.position });
    else loadPaused(edit.queue, edit.index, edit.position);
    toast.success('Queue restored');
  };
  const moveInQueue = (from: number, to: number) => {
    if (!queue[from] || !queue[to] || from === to) return;
    remember('Moved ' + getName(queue[from]));
    dispatch({ type: 'move', from, to });
  };

  const removeFromQueue = (idx: number) => {
    if (!queue[idx]) return;
    if (following) detachGuest();
    remember('Removed ' + getName(queue[idx]));
    dispatch({ type: 'remove', index: idx });
    const next = queue.filter((_, i) => i !== idx);
    if (idx !== qIndex) return;
    ++playbackRequest.current;
    disconnectStream();
    audioRef.current.pause();
    altAudioRef.current.pause();
    ytPlayerRef.current?.pauseVideo?.();
    setProgress(0);
    setIsPlaying(false);
    const at = Math.min(idx, next.length - 1);

    pendingLoad.current = false;
    pendingSeek.current = 0;
    if (!next.length) {
      onEmpty();
      setDuration(0);
      if (!privateMode) clearResume(user?.uid);
    } else if (isPlaying) {
      playSong(next, at);
    } else {
      pendingLoad.current = true;
      setPlayError(false);
      setDuration(playableTime(next[at]));
    }
  };

  useEffect(() => {
    onTrackEndRef.current = () => {
      flushListen(true);
      if (following) {
        setIsPlaying(false);
        return;
      }
      if (repeatMode === 'one') {
        if (currentSong?.source === 'youtube') ytPlayerRef.current?.seekTo(0, true);
        else {
          audioRef.current.currentTime = 0;
          playAudio(audioRef.current);
        }
      } else if (isShuffle && queue.length > 1) {
        playSong(queue, randomOther(queue.length, qIndex));
      } else if (qIndex < queue.length - 1) {
        playSong(queue, qIndex + 1);
      } else if (repeatMode === 'all') {
        playSong(queue, 0);
      } else {
        const more = autoplay && currentSong ? recommend(currentSong, queue) : [];
        if (more.length) playSong([...queue, ...more], queue.length);
        else setIsPlaying(false);
      }
    };
  }, [queue, qIndex, repeatMode, isShuffle, currentSong, quality, ytReady, autoplay, recommend, following]);

  useEffect(() => {
    if (qIndex >= 0 && qIndex < queue.length - 1) {
      const nextSong = queue[qIndex + 1];
      if (nextSong.source !== 'youtube' && nextSong.source !== 'soundcloud') {
        const nextUrl = audioSource(nextSong, quality)?.url;
        if (nextUrl) {
          preloaderRef.current.src = nextUrl;
          preloaderRef.current.preload = 'auto';
        }
      }
    }
  }, [qIndex, queue, quality, connectionChange]);

  useMediaSession(currentSong, {
    playing: isPlaying,
    requestPlayback,
    previous: () => playSong(queue, qIndex - 1),
    next: () => playSong(queue, qIndex + 1),
  });
  useEffect(() => {
    document.title = currentSong ? `${getName(currentSong)} • Void` : 'Void Music';
  }, [currentSong]);

  const [seekVersion, markSeek] = useReducer((x: number) => x + 1, 0);
  const seekTo = (t: number, fromRoom = false) => {
    if (following && !fromRoom) detachGuest();
    markSeek();
    if (pendingLoad.current) {
      pendingSeek.current = t;
      setProgress(t);
      handoff.schedule();
      return;
    }
    if (currentSong?.source === 'youtube') ytPlayerRef.current?.seekTo(t, true);
    else audioRef.current.currentTime = t;
    setProgress(t);
    handoff.schedule();
  };

  // Queue + playlist actions
  const enqueue = (songs: Track[], next = false) => {
    const items = songs.filter((song) => !unavailable(song));
    if (!items.length) return toast.error('No playable songs selected');
    if (!currentSong) return playSong(items, 0);
    remember(items.length === 1 ? 'Added ' + getName(items[0]) : 'Added ' + items.length + ' songs');
    const list = queue.slice();
    list.splice(next ? qIndex + 1 : list.length, 0, ...items);
    dispatch({ type: 'select', queue: list, index: qIndex });
    toast.success(next ? 'Plays next' : 'Added to queue');
  };
  const playNext = (song: Track) => enqueue([song], true);
  const addToQueue = (song: Track) => enqueue([song]);
  const startRadio = (seed: Track) => {
    const matches = recommend(seed, []);
    if (!matches.length)
      return toast('No suggestions yet. Add more songs to your library or try again when Home loads.');
    remember('Started song radio');
    setRepeatMode('none');
    setIsShuffle(false);
    playSong([seed, ...matches], 0);
    toast.success('Song radio · ' + matches.length + ' recommendations');
  };
  const playShuffled = (list: Track[]) => {
    const playable = list.filter((song) => !unavailable(song));
    for (let i = playable.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [playable[i], playable[j]] = [playable[j], playable[i]];
    }
    if (playable.length) playSong(playable, 0);
    else toast.error('No playable tracks in this list.');
  };

  // ───────── Playback engine: resume, crossfade, equalizer ─────────
  const latest = useRef({
    uid: user.uid,
    queue,
    qIndex,
    repeatMode,
    isShuffle,
    volume,
    song: currentSong,
    isPlaying,
  });
  latest.current = { uid: user?.uid, queue, qIndex, repeatMode, isShuffle, volume, song: currentSong, isPlaying };
  const volumeRef = useRef(1);
  volumeRef.current = volume;

  const detachMap = useRef(new WeakMap<HTMLAudioElement, () => void>());
  const eqRef = useRef<{ on: boolean; ok?: boolean; engine: Engine | null }>({
    on: false,
    ok: undefined,
    engine: null,
  });
  const pendingLoad = useRef(false);
  const pendingSeek = useRef(0);
  const loadingSeek = useRef<{ request: number; seconds: number } | null>(null);
  const restoredFor = useRef<string | null>(null);
  const crossRef = useRef({ secs: 0, busy: false, trigger: () => {} });
  const [eqSupported, setEqSupported] = useState<boolean | undefined>(undefined);
  const [sound, setSound] = useState<{ crossfade: number; eq: { on: boolean; gains: number[] } }>(() => {
    const flat = { crossfade: 0, eq: { on: false, gains: EQ_PRESETS.Flat } };
    try {
      const v = JSON.parse(readSetting('void_sound') || '{}');
      return {
        crossfade: [0, 3, 6, 9, 12].includes(v.crossfade) ? v.crossfade : 0,
        eq: {
          on: false,
          gains:
            Array.isArray(v.gains) && v.gains.length === 5
              ? v.gains.map((g: number) => Math.max(-12, Math.min(12, +g || 0)))
              : EQ_PRESETS.Flat,
        },
      };
    } catch {
      return flat;
    }
  });
  useEffect(() => {
    writeSetting('void_sound', JSON.stringify({ crossfade: sound.crossfade, gains: sound.eq.gains }));
  }, [sound.crossfade, sound.eq.gains]);

  const seekWhenReady = (element: HTMLAudioElement, seconds: number) => {
    const request = playbackRequest.current;
    loadingSeek.current = { request, seconds };
    const seek = () => {
      if (request !== playbackRequest.current || element !== audioRef.current) return;
      loadingSeek.current = null;
      try {
        element.currentTime = seconds;
      } catch {
        /* stream cannot seek */
      }
    };
    if (element.readyState >= 1) seek();
    else element.addEventListener('loadedmetadata', seek, { once: true });
  };

  // Both audio elements get the same listeners; only the one in audioRef.current is "live"
  const wireAudio = (a: PlayerElement) => {
    const live = () => a === audioRef.current;
    const onTime = () => {
      if (!live() || pendingLoad.current || !latest.current.song || latest.current.song.source === 'youtube')
        return;
      setProgress(a.currentTime);
      if (Number.isFinite(a.duration)) setDuration(a.duration);
      const c = crossRef.current;
      if (
        c.secs > 0 &&
        !c.busy &&
        !a.paused &&
        Number.isFinite(a.duration) &&
        a.duration > c.secs * 2 &&
        a.duration - a.currentTime <= c.secs
      ) {
        c.busy = true;
        c.trigger();
      }
    };
    const evts = {
      loadedmetadata: () => {
        const track = latest.current.song;
        const seconds = a.duration;
        if (!live() || pendingLoad.current || !preview(track) || !Number.isFinite(seconds) || seconds <= 0) return;
        if (!track.downloadUrl?.some((item) => item.url === a.currentSrc || item.url === a.src)) return;
        setDuration(seconds);
        dispatch({ type: 'preview', song: track, seconds });
      },
      timeupdate: onTime,
      ended: () => {
        if (live()) onTrackEndRef.current();
      },
      waiting: () => {
        if (live()) setBuffering(true);
      },
      playing: () => {
        if (live()) setBuffering(false);
      },
      canplay: () => {
        if (live()) setBuffering(false);
      },
      error: () => {
        if (!live() || !a.getAttribute('src')) return;
        setBuffering(false);
        if (a.__bound) {
          eqBlocked();
          return;
        } // the equalizer needs CORS; fall back to plain playback
        setPlayError(true);
        setIsPlaying(false);
      },
    };
    Object.entries(evts).forEach(([e, f]) => a.addEventListener(e, f));
    return () => Object.entries(evts).forEach(([e, f]) => a.removeEventListener(e, f));
  };
  useEffect(() => {
    [audioRef.current, altAudioRef.current].forEach((el) => detachMap.current.set(el, wireAudio(el)));
    return () => [audioRef.current, altAudioRef.current].forEach((el) => detachMap.current.get(el)?.());
  }, []);

  const makeElement = (bound: boolean, from: PlayerElement) => {
    const el: PlayerElement = new Audio();
    el.preload = 'auto';
    if (bound) el.crossOrigin = 'anonymous'; // must be set before loading, or the browser silences a bound element
    if (from) {
      el.muted = from.muted;
      el.defaultPlaybackRate = from.defaultPlaybackRate;
      el.playbackRate = from.playbackRate;
    }
    el.volume = volumeRef.current;
    detachMap.current.set(el, wireAudio(el));
    if (bound && eqRef.current.engine) {
      eqRef.current.engine.bind(el);
      el.__bound = true;
    }
    return el;
  };
  const retire = (el: PlayerElement) => {
    cancelFade(el);
    detachMap.current.get(el)?.();
    detachMap.current.delete(el);
    try {
      el.pause();
      el.removeAttribute('src');
      el.load();
    } catch {
      /* already gone */
    }
  };
  const wantsEq = (song: Track) =>
    eqRef.current.on && eqRef.current.ok !== false && (!song.source || song.source === 'saavn');
  // The active element must be the right kind for this song: bound to the equalizer, or plain
  const ensureElement = (song: Track) => {
    const cur = audioRef.current,
      want = wantsEq(song);
    if (!!cur.__bound === want) return;
    audioRef.current = makeElement(want, cur);
    retire(cur);
  };
  const reloadCurrent = (song: Track, forcePlay?: boolean) => {
    const el = audioRef.current,
      src = el.getAttribute('src');
    if (!src || !!el.__bound === wantsEq(song)) return;
    const t = el.currentTime,
      was = forcePlay ?? !el.paused;
    ensureElement(song);
    const next = audioRef.current;
    next.src = src;
    if (t > 1) seekWhenReady(next, t);
    if (was) playAudio(next);
  };
  const setEqOn = (on: boolean) => {
    const E = eqRef.current;
    if (on) {
      E.engine = E.engine || createEq();
      E.engine.resume();
      E.engine.setGains(sound.eq.gains);
      setEqSupported(undefined);
    }
    E.on = on;
    setSound((x) => ({ ...x, eq: { ...x.eq, on } }));
    const song = currentSongRef.current;
    if (song && song.source !== 'youtube') reloadCurrent(song);
  };
  const eqBlocked = () => {
    const E = eqRef.current;
    E.ok = false;
    E.on = false;
    setSound((x) => ({ ...x, eq: { ...x.eq, on: false } }));
    setEqSupported(false);
    toast.error('The equalizer can’t be used with this audio, so it’s been turned off.');
    const song = currentSongRef.current;
    if (song) reloadCurrent(song, latest.current.isPlaying);
  };
  useEffect(() => {
    const E = eqRef.current;
    if (E.engine) E.engine.setGains(sound.eq.on ? sound.eq.gains : EQ_PRESETS.Flat);
  }, [sound.eq.gains, sound.eq.on]);

  const swapForCrossfade = () => {
    const out = audioRef.current,
      inc = altAudioRef.current;
    inc.pause();
    inc.muted = out.muted;
    inc.defaultPlaybackRate = out.defaultPlaybackRate;
    inc.playbackRate = out.playbackRate;
    audioRef.current = inc;
    altAudioRef.current = out;
    return out;
  };
  const startFades = (out: PlayerElement, inc: PlayerElement) => {
    const ms = crossRef.current.secs * 1000;
    fadeVolume(inc, volumeRef.current, ms, null, { shape: 'in' });
    fadeVolume(
      out,
      0,
      ms,
      () => {
        out.pause();
        out.volume = volumeRef.current;
      },
      { shape: 'out' },
    );
  };
  crossRef.current.secs = following ? 0 : sound.crossfade;
  crossRef.current.trigger = () => {
    const { queue: q, qIndex: i, repeatMode: rm, isShuffle: sh } = latest.current;
    const n =
      rm === 'one' ? null : sh ? randomOther(q.length, i) : i < q.length - 1 ? i + 1 : rm === 'all' ? 0 : null;
    const next = n == null ? null : q[n];
    if (
      n != null &&
      next &&
      next.source !== 'youtube' &&
      next.source !== 'soundcloud' &&
      Array.isArray(next.downloadUrl) &&
      next.downloadUrl.length
    )
      playSong(q, n, { fade: true });
  };
  useEffect(() => {
    crossRef.current.busy = false;
  }, [currentSong?.source, currentSong?.id]);

  // Where you left off: saved on the device, restored paused after sign-in
  const playbackSnapshot = () => {
    const state = latest.current;
    const position = pendingLoad.current
      ? pendingSeek.current
      : loadingSeek.current?.request === playbackRequest.current
        ? loadingSeek.current.seconds
        : state.song?.source === 'youtube'
          ? ytPlayerRef.current?.getCurrentTime?.() || 0
          : audioRef.current.currentTime || 0;
    return { ...state, position };
  };
  const persist = () => {
    const state = playbackSnapshot();
    if (!privateMode && state.uid && state.song) saveResume(state.uid, state);
  };
  const handoff = useHandoff({
    suspended: privateMode || following,
    uid: user.uid,
    queue,
    qIndex,
    isPlaying,
    repeatMode,
    isShuffle,
    snapshot: playbackSnapshot,
    pause: () => {
      ++playbackRequest.current;
      audioRef.current.pause();
      altAudioRef.current.pause();
      ytPlayerRef.current?.pauseVideo?.();
      setIsPlaying(false);
      toast('Playback moved to another device.');
    },
    resume: (remote) => {
      setRepeatMode(remote.repeatMode);
      setIsShuffle(remote.isShuffle);
      playSong(remote.queue, remote.qIndex, { resumeAt: remote.position });
    },
  });
  useEffect(() => {
    persist();
  }, [queue, qIndex, volume, repeatMode, isShuffle]);
  useEffect(() => {
    const tick = setInterval(() => {
      if (latest.current.isPlaying) persist();
    }, 5000);
    const hide = () => {
      if (document.hidden) persist();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', persist);
    return () => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', persist);
    };
  }, []);
  useEffect(() => {
    if (privateMode || !user || restoredFor.current === user.uid) return;
    restoredFor.current = user.uid;
    if (currentSongRef.current) return;
    const r = loadResume(user.uid);
    if (!r) return;
    const song = r.queue[r.qIndex];
    dispatch({ type: 'select', queue: r.queue, index: r.qIndex });
    setProgress(r.position);
    setDuration(playableTime(song));
    setRepeatMode(r.repeatMode);
    setIsShuffle(r.isShuffle);
    changeVol(r.volume);
    pendingLoad.current = true;
    pendingSeek.current = r.position; // nothing is loaded until you press play
  }, [user?.uid]);

  const finishAd = () => {
    const pending = ads.finish();
    if (pending && (!pending.opts.fromRoom || following))
      playSong(pending.list, pending.idx, { ...pending.opts, afterAd: true });
  };
  const { flushListen, yearWrites } = useListeningStats({
    privateMode,
    uid: user.uid,
    currentSong,
    isPlaying,
    buffering,
    playError,
    stats,
    setStats,
    active,
    onPlay: ads.countPlay,
  });
  const prepareSignOut = async () => {
    ++playbackRequest.current;
    persist();
    const sync = handoff.publish(false, true);
    flushListen(true);
    altAudioRef.current.pause();
    audioRef.current.pause();
    ytPlayerRef.current?.pauseVideo?.();
    setIsPlaying(false);
    // Do not block sign-out when offline.
    await Promise.race([
      Promise.all([sync, yearWrites.current]),
      new Promise((resolve) => setTimeout(resolve, 1200)),
    ]);
  };

  useEffect(() => {
    setBuffering(false);
  }, [currentSong?.source, currentSong?.id]);

  useEffect(() => {
    active.current = true;

    return () => {
      active.current = false;
      ++playbackRequest.current;
      persist();
      disconnectStream();
      for (const element of [audioRef.current, altAudioRef.current, preloaderRef.current]) retire(element);
      eqRef.current.engine?.close();
      toast.remove();
      document.title = 'Void Music';
    };
  }, []);

  return {
    queue,
    qIndex,
    currentSong,
    isPlaying,
    playError,
    buffering,
    progress,
    duration,
    quality,
    isShuffle,
    repeatMode,
    volume,
    speed,
    muted,
    sleepMin,
    sound,
    setSound,
    eqSupported,
    setEqOn,
    applySleep,
    applySpeed,
    toggleMute,
    changeVol,
    seekTo,
    seekVersion,
    playSong,
    handleQualityChange,
    togglePlay,
    toggleRepeat,
    toggleShuffle,
    moveInQueue,
    removeFromQueue,
    playNext,
    addToQueue,
    enqueue,
    undoQueue,
    edits,
    requestPlayback,
    loadPaused,
    playbackSnapshot,
    startRadio,
    playShuffled,
    handoff,
    ad: ads.ad,
    finishAd,
    prepareSignOut,
  };
}
export type Player = ReturnType<typeof usePlayer>;
