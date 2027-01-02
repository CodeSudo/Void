import { audioIssue, needsRepair, playbackMessages, type PlaybackIssue } from './playbackIssue';
import { watchAudio } from './audioEvents';
import { shuffledQueue, smartQueue, suggested, restoreUpcoming } from './shuffle';
import { advanceIndex, overlapMs, preloadURL } from './transitions';
import { pauseSources } from './controls';
import { QUALITIES, network, lowerSource } from '../domain/quality';
import { useEffect, useRef, useState, useReducer } from 'react';
import toast from 'react-hot-toast';
import type { User } from 'firebase/auth';
import type { Track, Repeat } from '../domain/music';
import type { Stats } from '../domain/userdata';
import { clearResume, saveResume, loadResume } from '../domain/userdata';
import { getName } from '../domain/display';
import { audioSource, playableTime, sameTrack, unavailable, trackKey } from '../domain/tracks';
import { readSetting, writeSetting } from '../library/library';
import { createEq, fadeVolume, cancelFade, EQ_PRESETS } from './audioFx';
import { useHandoff } from './useHandoff';
import { useListeningStats } from './useListeningStats';
import { useAdBreak } from './useAdBreak';
import { usePlaybackControls } from './usePlaybackControls';
import { useYouTubePlayer } from './useYouTubePlayer';
import { emptyQueue, queueReducer } from './queue';

type PlayOptions = {
  fromRoom?: boolean;
  resumeAt?: number;
  afterAd?: boolean;
  retry?: boolean;
  alternate?: string;
  advance?: boolean;
  order?: 'smart' | 'shuffle' | 'keep' | 'sequential';
  fadeMs?: number;
};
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
  recommend(seed: Track, skip: Track[], context: 'Smart Shuffle' | 'Song radio' | 'Autoplay'): Track[];
  onEmpty(): void;
}
export { QUALITIES } from '../domain/quality';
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
  const deviceAudioRef = useRef<HTMLAudioElement>(null);

  const playbackRequest = useRef(0);
  // Player State
  const [isPlaying, setIsPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [issue, setIssue] = useState<PlaybackIssue | null>(null);
  const playError = issue !== null;
  const [{ queue, qIndex }, dispatch] = useReducer(queueReducer, emptyQueue);
  const currentSong = queue[qIndex] ?? null;
  const [failedTracks, setFailedTracks] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    if (!currentSong || (!needsRepair(issue) && !isPlaying)) return;
    const key = trackKey(currentSong);
    setFailedTracks((old) => {
      if (old.has(key) === playError) return old;
      const next = new Set(old);
      if (playError) next.add(key);
      else next.delete(key);
      return next;
    });
  }, [currentSong, issue, playError, isPlaying]);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  // Keep the last confirmed position if the browser resets currentTime on an error.
  const failedPosition = useRef<number | null>(null);
  failedPosition.current = playError ? progress : null;

  const [quality, setQuality] = useState(() => {
    const saved = readSetting('void_quality');
    return saved && QUALITIES.some(([key]) => key === saved) ? saved : '320kbps';
  });
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<Repeat>('none');
  const shufflePlan = useRef<ReturnType<typeof shuffledQueue> | null>(null);
  const nextIndex = advanceIndex(queue.length, qIndex, repeatMode);

  const currentSongRef = useRef<Track | null>(null);
  useEffect(() => {
    currentSongRef.current = currentSong;
  }, [currentSong]);

  const onTrackEndRef = useRef(() => {});

  // Arm once per selected occurrence and consume only after a transport confirms playback.
  const pendingPlay = useRef<Track | null>(null);
  const confirmPlay = (video: boolean) => {
    const song = pendingPlay.current;
    if (!song || (song.source === 'youtube') !== video) return;
    pendingPlay.current = null;
    addToHistory(song);
  };
  const { ytPlayerRef, ytReady, startVideo } = useYouTubePlayer({
    onPlaying: () => confirmPlay(true),
    currentSong,
    currentSongRef,
    isPlaying,
    onTrackEndRef,
    setIsPlaying,
    setIssue,
    setBuffering,
    setProgress,
    setDuration,
  });
  const { volume, speed, muted, sleepMin, applySleep, applySpeed, toggleMute, changeVol } = usePlaybackControls(
    audioRef,
    ytPlayerRef,
    () => {
      deviceAudioRef.current?.pause();
      requestPlayback(false);
    },
  );
  const ads = useAdBreak<PlayRequest>(user.uid, () => {
    stopBlend();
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
    setIssue(null);
    setBuffering(true);
    try {
      await element.play();
      if (!current()) return;
      setBuffering(false);
      setIsPlaying(!element.paused);
      if (song && !element.paused) confirmPlay(false);
    } catch (error) {
      if (!current()) return;
      setIsPlaying(false);
      setBuffering(false);
      const failure = audioIssue(error, element.error?.code);
      if (failure) setIssue(failure);
    }
  };

  const playSong = async (list: Track[], idx: number, opts: PlayOptions = {}) => {
    if (!active.current || !list?.[idx]) return;
    if (navigator.onLine === false)
      return toast('Offline. Play saved audio from Library → On this device.', { id: 'offline-stream' });
    if (unavailable(list[idx])) return toast.error('This track is unavailable.');
    if (list.some(unavailable)) {
      idx = list.slice(0, idx).filter((song) => !unavailable(song)).length;
      list = list.filter((song) => !unavailable(song));
    }

    if (following && !opts.fromRoom && !opts.afterAd) detachGuest();
    if (!opts.afterAd && ads.defer({ list, idx, opts })) return;
    stopBlend();
    ++playbackRequest.current;
    setIssue(null);
    // Every transport, including the preloader and lock screen, reads the
    // same materialized queue. Don't roll again on a skip, ad or retry.
    if (
      opts.order === 'smart' ||
      opts.order === 'shuffle' ||
      (isShuffle && !opts.order && list !== queue && !opts.fromRoom && opts.resumeAt == null)
    ) {
      const start = opts.order === 'shuffle' ? -1 : idx;
      const plan =
        opts.order === 'smart'
          ? smartQueue(list, recommend(list[0], list, 'Smart Shuffle'))
          : shuffledQueue(list, start);
      if (opts.order === 'smart' && plan.queue.length === list.length)
        toast('No new suggestions yet. Shuffling your songs.');
      shufflePlan.current = plan;
      list = plan.queue;
      setIsShuffle(true);
    } else if (opts.order === 'sequential') setIsShuffle(false);
    dispatch({ type: 'select', queue: list, index: idx });
    if (shufflePlan.current?.queue !== list) shufflePlan.current = null;
    const s = list[idx];
    if (!opts.retry) pendingPlay.current = s;
    const resumeAt =
      opts.resumeAt ?? (pendingLoad.current && sameTrack(s, currentSongRef.current) ? pendingSeek.current : 0);
    pendingLoad.current = false;
    pendingSeek.current = 0;
    if (opts.advance || opts.resumeAt != null || !sameTrack(s, currentSongRef.current)) {
      setProgress(resumeAt);
      setDuration(playableTime(s));
    }

    if (s.source === 'youtube') {
      setBuffering(false);
      setIsPlaying(false);
      audioRef.current.pause();
      startVideo(String(s.id), resumeAt);
      return;
    }

    if (ytPlayerRef.current && typeof ytPlayerRef.current.pauseVideo === 'function') {
      ytPlayerRef.current.pauseVideo();
    }

    const url = opts.alternate || audioSource(s, quality)?.url || '';

    if (url) {
      const warm = preloaderRef.current;
      const reuse = opts.advance && !opts.afterAd && matchesPreload(warm, s);
      const outgoing = audioRef.current;
      const fade = reuse && opts.fadeMs && !outgoing.paused ? opts.fadeMs : 0;
      if (reuse) {
        // Move the buffered element itself into the live slot. Setting src
        // again would throw away its decoder state and its downloaded data.
        preloaderRef.current = altAudioRef.current;
        altAudioRef.current = outgoing;
        if (!fade) outgoing.pause();
        audioRef.current = warm;
        warm.muted = outgoing.muted;
        warm.defaultPlaybackRate = outgoing.defaultPlaybackRate;
        warm.playbackRate = outgoing.playbackRate;
      } else ensureElement(s);
      const el = audioRef.current;
      if (!reuse && (opts.retry || el.getAttribute('src') !== url || el.error)) el.src = url;
      else if (!reuse && !resumeAt && el.readyState >= 1) el.currentTime = 0;
      el.volume = fade ? 0 : volumeRef.current;
      if (opts.resumeAt != null || resumeAt > 0) seekWhenReady(el, resumeAt);
      const request = playbackRequest.current;
      await playAudio(el, s);
      if (fade && request === playbackRequest.current && audioRef.current === el) {
        if (el.paused || outgoing.paused || el.volume !== 0) stopBlend();
        else
          startFades(
            outgoing,
            el,
            Math.min(
              fade,
              Math.max(1, ((outgoing.duration - outgoing.currentTime) * 1000) / outgoing.playbackRate),
            ),
          );
      }
    } else {
      audioRef.current.pause();
      setIssue('unavailable');
      setIsPlaying(false);
      setBuffering(false);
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
          (source.quality || 'automatic quality') +
          ' instead.',
      );
    }
    stopBlend();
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
    if (!playing) {
      stopBlend();
      pauseSources({
        audio: audioRef.current,
        alternate: altAudioRef.current,
        video: ytPlayerRef.current,
        following,
        fromRoom,
        detachGuest,
      });
      setIsPlaying(false);
      setBuffering(false);
      return;
    }
    if (!currentSong || ads.isOpen()) return;
    if (navigator.onLine === false) {
      toast('Offline. Play saved audio from Library → On this device.', { id: 'offline-stream' });
      return;
    }
    if (pendingLoad.current || playError) {
      const resumeAt = pendingLoad.current ? pendingSeek.current : playbackSnapshot().position;
      void playSong(queue, qIndex, { fromRoom, resumeAt, retry: playError });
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
    if (!currentSong) return;
    const plan = shufflePlan.current;
    if (!isShuffle) {
      const next = shuffledQueue(queue, qIndex);
      shufflePlan.current = next;
      dispatch({ type: 'select', queue: next.queue, index: qIndex });
    } else {
      if (plan?.queue === queue) dispatch({ type: 'select', queue: restoreUpcoming(plan, qIndex), index: qIndex });
      else if (queue.some(suggested))
        dispatch({
          type: 'select',
          queue: queue.filter((song, i) => i <= qIndex || !suggested(song)),
          index: qIndex,
        });
      shufflePlan.current = null;
    }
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
    stopBlend();
    ++playbackRequest.current;
    audioRef.current.pause();
    altAudioRef.current.pause();
    ytPlayerRef.current?.pauseVideo?.();
    pendingPlay.current = null;
    pendingLoad.current = true;
    pendingSeek.current = position;
    setBuffering(false);
    setProgress(position);
    setIssue(null);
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
    else if (edit.playing && navigator.onLine !== false)
      playSong(edit.queue, edit.index, { resumeAt: edit.position });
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
    pendingPlay.current = null;
    stopBlend();
    ++playbackRequest.current;
    audioRef.current.pause();
    altAudioRef.current.pause();
    ytPlayerRef.current?.pauseVideo?.();
    setProgress(0);
    setIsPlaying(false);
    const at = Math.min(idx, next.length - 1);

    pendingLoad.current = false;
    pendingSeek.current = 0;
    setBuffering(false);
    if (!next.length) {
      onEmpty();
      setDuration(0);
      if (!privateMode) clearResume(user?.uid);
    } else if (isPlaying && navigator.onLine !== false) {
      playSong(next, at, { order: 'keep' });
    } else {
      pendingLoad.current = true;
      setIssue(null);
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
      if (navigator.onLine === false) {
        // Park on the next occurrence. Reconnection alone must never start audio.
        loadPaused(queue, nextIndex ?? qIndex, 0);
        return;
      }
      if (repeatMode === 'one') {
        pendingPlay.current = currentSong;
        if (currentSong?.source === 'youtube') ytPlayerRef.current?.seekTo(0, true);
        else {
          audioRef.current.currentTime = 0;
          playAudio(audioRef.current);
        }
      } else if (nextIndex !== null) {
        void playSong(queue, nextIndex, { advance: true });
      } else {
        const more = autoplay && currentSong ? recommend(currentSong, queue, 'Autoplay') : [];
        if (more.length) playSong([...queue, ...more], queue.length);
        else setIsPlaying(false);
      }
    };
  }, [
    queue,
    qIndex,
    nextIndex,
    repeatMode,
    isShuffle,
    currentSong,
    quality,
    ytReady,
    autoplay,
    recommend,
    following,
  ]);

  const [seekVersion, markSeek] = useReducer((x: number) => x + 1, 0);
  const seekTo = (t: number, fromRoom = false) => {
    if (following && !fromRoom) detachGuest();
    stopBlend();
    markSeek();
    if (pendingLoad.current) {
      pendingSeek.current = t;
      setProgress(t);
      handoff.schedule();
      return;
    }
    if (loadingSeek.current?.request === playbackRequest.current) {
      loadingSeek.current.seconds = t;
    } else if (!playError) {
      if (currentSong?.source === 'youtube') ytPlayerRef.current?.seekTo(t, true);
      else audioRef.current.currentTime = t;
    }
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
    const matches = recommend(seed, [], 'Song radio');
    if (!matches.length)
      return toast('No suggestions yet. Add more songs to your library or try again when Home loads.');
    remember('Started song radio');
    setRepeatMode('none');
    playSong([seed, ...matches], 0, { order: 'sequential' });
    toast.success('Song radio · ' + matches.length + ' recommendations');
  };
  const playShuffled = (list: Track[], smart = false) => {
    const playable = list.filter((song) => !unavailable(song));
    if (playable.length) playSong(playable, 0, { order: smart ? 'smart' : 'shuffle' });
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
  const crossRef = useRef({ busy: false, trigger: () => {} });
  const [eqSupported, setEqSupported] = useState<boolean | undefined>(undefined);
  const [sound, setSound] = useState<{
    gapless: boolean;
    crossfade: number;
    eq: { on: boolean; gains: number[] };
  }>(() => {
    const flat = { gapless: true, crossfade: 0, eq: { on: false, gains: EQ_PRESETS.Flat } };
    try {
      const v = JSON.parse(readSetting('void_sound') || '{}');
      return {
        gapless: v.gapless !== false,
        crossfade: Number.isInteger(v.crossfade) && v.crossfade >= 0 && v.crossfade <= 12 ? v.crossfade : 0,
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
    writeSetting(
      'void_sound',
      JSON.stringify({ gapless: sound.gapless, crossfade: sound.crossfade, gains: sound.eq.gains }),
    );
  }, [sound.gapless, sound.crossfade, sound.eq.gains]);

  const seekWhenReady = (element: HTMLAudioElement, seconds: number) => {
    const request = playbackRequest.current;
    const target = { request, seconds };
    loadingSeek.current = target;
    const seek = () => {
      if (request !== playbackRequest.current || element !== audioRef.current || loadingSeek.current !== target)
        return;
      loadingSeek.current = null;
      try {
        element.currentTime = target.seconds;
      } catch {
        /* stream cannot seek */
      }
    };
    if (element.readyState >= 1) seek();
    else element.addEventListener('loadedmetadata', seek, { once: true });
  };

  const wireAudio = (a: PlayerElement) =>
    watchAudio(a, {
      active: () =>
        active.current &&
        a === audioRef.current &&
        !pendingLoad.current &&
        !!latest.current.song &&
        latest.current.song.source !== 'youtube',
      progress: (seconds, length) => {
        if (loadingSeek.current?.request === playbackRequest.current || failedPosition.current !== null) return;
        setProgress(seconds);
        if (Number.isFinite(length)) setDuration(length);
        if (!a.paused && !crossRef.current.busy) crossRef.current.trigger();
      },
      ended: () => onTrackEndRef.current(),
      buffering: setBuffering,
      playing: (playing) => {
        if (!playing) stopBlend();
        else confirmPlay(false);
        setIsPlaying(playing);
      },
      failed: () => {
        if (a.__bound) {
          eqBlocked();
          return;
        }
        stopBlend();
        if (
          loadingSeek.current?.request !== playbackRequest.current &&
          Number.isFinite(a.currentTime) &&
          a.currentTime > 0
        )
          setProgress(a.currentTime);
        a.pause();
        setIssue(audioIssue(undefined, a.error?.code));
        setIsPlaying(false);
      },
    });
  useEffect(() => {
    [audioRef.current, altAudioRef.current, preloaderRef.current].forEach((el) =>
      detachMap.current.set(el, wireAudio(el)),
    );
    return () =>
      [audioRef.current, altAudioRef.current, preloaderRef.current].forEach((el) => detachMap.current.get(el)?.());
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
    stopBlend();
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

  function matchesPreload(element: PlayerElement, song: Track) {
    return (
      !element.error &&
      element.currentTime === 0 &&
      !!element.__bound === wantsEq(song) &&
      element.getAttribute('src') === audioSource(song, quality)?.url
    );
  }
  function stopBlend() {
    const current = audioRef.current,
      out = altAudioRef.current;
    cancelFade(current);
    cancelFade(out);
    out.pause();
    current.volume = volumeRef.current;
    out.volume = volumeRef.current;
  }
  useEffect(() => stopBlend(), [volume, muted, speed, sound.crossfade, following]);
  useEffect(() => {
    const next = nextIndex === null ? undefined : queue[nextIndex];
    const url = preloadURL(currentSong, next, quality, {
      following,
      online: navigator.onLine !== false,
      saveData: network()?.saveData === true,
      gapless: sound.gapless,
      crossfade: sound.crossfade,
    });
    const spare = preloaderRef.current;
    if (!url || !next) {
      if (spare.getAttribute('src')) {
        spare.removeAttribute('src');
        spare.load();
      }
      return;
    }
    if (!isPlaying || pendingLoad.current || matchesPreload(spare, next)) return;
    const want = wantsEq(next);
    if (!!spare.__bound !== want) {
      preloaderRef.current = makeElement(want, audioRef.current);
      retire(spare);
    }
    const el = preloaderRef.current;
    el.preload = 'auto';
    el.src = url;
    el.load();
  }, [
    currentSong,
    queue,
    nextIndex,
    qIndex,
    quality,
    connectionChange,
    sound.gapless,
    sound.crossfade,
    sound.eq.on,
    following,
    isPlaying,
  ]);

  function startFades(out: PlayerElement, inc: PlayerElement, ms: number) {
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
  }
  crossRef.current.trigger = () => {
    if (
      !sound.crossfade ||
      following ||
      nextIndex === null ||
      navigator.onLine === false ||
      !isPlaying ||
      ads.isOpen()
    )
      return;
    const inc = preloaderRef.current;
    if (!matchesPreload(inc, queue[nextIndex])) return;
    const fadeMs = overlapMs(sound.crossfade, audioRef.current, inc);
    if (!fadeMs) return;
    crossRef.current.busy = true;
    flushListen(true);
    void playSong(queue, nextIndex, { advance: true, fadeMs });
  };
  useEffect(() => {
    crossRef.current.busy = false;
  }, [currentSong, qIndex, queue, ads.ad]);
  // Where you left off: saved on the device, restored paused after sign-in
  const playbackSnapshot = () => {
    const state = latest.current;
    const position = pendingLoad.current
      ? pendingSeek.current
      : loadingSeek.current?.request === playbackRequest.current
        ? loadingSeek.current.seconds
        : failedPosition.current !== null
          ? failedPosition.current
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
      stopBlend();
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
  }, [queue, qIndex, volume, repeatMode, isShuffle, isPlaying, playError]);
  useEffect(() => {
    // A scrub can issue dozens of seeks. Save the final position once the slider settles.
    if (!seekVersion || privateMode) return;
    const timeout = setTimeout(persist, 250);
    return () => clearTimeout(timeout);
  }, [seekVersion, privateMode]);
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
    stopBlend();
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
    active.current = true;

    return () => {
      active.current = false;
      ++playbackRequest.current;
      persist();
      for (const element of [audioRef.current, altAudioRef.current, preloaderRef.current]) retire(element);
      eqRef.current.engine?.close();
      toast.remove();
      document.title = 'Void Music';
    };
  }, []);

  const lower =
    currentSong && (needsRepair(issue) || issue === 'network')
      ? lowerSource(currentSong, audioRef.current.getAttribute('src'))
      : undefined;
  return {
    deviceAudioRef,
    failureMessage: issue ? playbackMessages[issue] : '',
    lowerRetry: lower
      ? {
          quality: lower.quality,
          run: () =>
            playSong(queue, qIndex, { retry: true, resumeAt: playbackSnapshot().position, alternate: lower.url }),
        }
      : null,
    queue,
    qIndex,
    currentSong,
    isPlaying,
    playError,
    failedTracks,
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
