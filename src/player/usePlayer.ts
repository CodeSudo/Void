import { useEffect, useRef, useState, useReducer } from 'react';
import toast from 'react-hot-toast';
import type { User } from 'firebase/auth';
import type { Track, Repeat } from '../domain/music';
import type { Stats } from '../domain/userdata';
import { clearResume, saveResume, loadResume } from '../domain/userdata';
import { getName } from '../domain/display';
import { APIs } from '../catalog/api';
import { audioSource, playableTime, sameTrack, unavailable, preview } from '../domain/tracks';
import { readSetting, writeSetting } from '../library/library';
import { createEq, fadeVolume, cancelFade, EQ_PRESETS } from './audioFx';
import { useHandoff } from './useHandoff';
import { useListeningStats } from './useListeningStats';
import { useMediaSession } from './useMediaSession';
import { loadAds, pickAd, createAdGate, type Ad } from './ads';
import { emptyQueue, queueReducer } from './queue';

type PlayOptions = { resumeAt?: number; afterAd?: boolean; fade?: boolean };
type PlayRequest = { list: Track[]; idx: number; opts: PlayOptions };
type Engine = ReturnType<typeof createEq>;
type PlayerElement = HTMLAudioElement & { __bound?: boolean };
interface PlayerOptions {
  user: User;
  active: React.MutableRefObject<boolean>;
  addToHistory(song: Track): void;
  stats: Stats | null;
  setStats: React.Dispatch<React.SetStateAction<Stats | null>>;
  onEmpty(): void;
}
export const QUALITIES = [
  ['96kbps', 'Low'],
  ['160kbps', 'Medium'],
  ['320kbps', 'High'],
  ['Premium', 'Premium'],
];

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

export function usePlayer({ user, active, addToHistory, stats, setStats, onEmpty }: PlayerOptions) {
  // Standard HTML5 Player Refs
  const audioRef = useAudioElement();
  const preloaderRef = useAudioElement();

  // YouTube IFrame Player Refs
  const ytPlayerRef = useRef<YT.Player | null>(null);
  const playbackRequest = useRef(0);
  const ytProgressInterval = useRef<ReturnType<typeof setInterval>>();
  const [ytReady, setYtReady] = useState(false);

  // Player State
  const [isPlaying, setIsPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [playError, setPlayError] = useState(false);
  const [{ queue, qIndex }, dispatch] = useReducer(queueReducer, emptyQueue);
  const currentSong = queue[qIndex] ?? null;
  const [progress, setProgress] = useState(0);
  const [bufferProgress, setBufferProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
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

  // --- YOUTUBE IFRAME INITIALIZATION ---
  const initYTPlayer = (videoId = '', start = 0) => {
    setYtReady(false);
    if (ytPlayerRef.current && typeof ytPlayerRef.current.destroy === 'function') {
      try {
        ytPlayerRef.current.destroy();
      } catch (e) {}
    }

    ytPlayerRef.current = new window.YT.Player('hidden-yt-player', {
      height: '0',
      width: '0',
      videoId: videoId,
      playerVars: { start: Math.floor(start), autoplay: 1, controls: 0, origin: window.location.origin },
      events: {
        onReady: (event) => {
          if (event.target !== ytPlayerRef.current) return;
          setYtReady(true);
          if (
            videoId &&
            currentSongRef.current?.source === 'youtube' &&
            String(currentSongRef.current.id) === videoId
          )
            event.target.playVideo();
        },
        onStateChange: (event) => {
          if (event.target !== ytPlayerRef.current || currentSongRef.current?.source !== 'youtube') return;
          if (event.data === window.YT.PlayerState.PLAYING) {
            setPlayError(false);
            setIsPlaying(true);
          }
          if (event.data === window.YT.PlayerState.PAUSED) {
            setIsPlaying(false);
          }
          if (event.data === window.YT.PlayerState.ENDED) {
            onTrackEndRef.current();
          }
        },
        onError: (event) => {
          if (event.target !== ytPlayerRef.current || currentSongRef.current?.source !== 'youtube') return;
          setPlayError(true);
          setIsPlaying(false);
          setBuffering(false);
        },
      },
    });
  };

  useEffect(() => {
    const ready = () => {
      if (!ytPlayerRef.current) initYTPlayer();
    };
    if (!window.YT?.Player) {
      window.onYouTubeIframeAPIReady = ready;
      const src = 'https://www.youtube.com/iframe_api';
      if (!document.querySelector(`script[src="${src}"]`)) {
        const tag = document.createElement('script');
        tag.src = src;
        tag.onerror = () => tag.remove();
        document.head.appendChild(tag);
      }
    } else ready();
    return () => {
      if (window.onYouTubeIframeAPIReady === ready) delete window.onYouTubeIframeAPIReady;
      ytPlayerRef.current?.destroy?.();
      ytPlayerRef.current = null;
    };
  }, []);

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
    if (adOpen.current && !opts.afterAd) {
      pendingAd.current = { list, idx, opts };
      return;
    } // an ad is on screen: remember the latest request
    if (!opts.afterAd && adDue()) {
      openAd({ list, idx, opts });
      return;
    }
    const request = ++playbackRequest.current;
    setPlayError(false);
    dispatch({ type: 'select', queue: list, index: idx });
    const s = list[idx];
    const resumeAt =
      opts.resumeAt ?? (pendingLoad.current && sameTrack(s, currentSongRef.current) ? pendingSeek.current : 0);
    pendingLoad.current = false;
    pendingSeek.current = 0;
    if (opts.resumeAt != null || !sameTrack(s, currentSongRef.current)) {
      setProgress(resumeAt);
      setBufferProgress(0);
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
      if (ytReady && ytPlayerRef.current && typeof ytPlayerRef.current.loadVideoById === 'function') {
        ytPlayerRef.current.loadVideoById({ videoId: String(s.id), startSeconds: resumeAt });
        ytPlayerRef.current.playVideo();
      } else {
        initYTPlayer(String(s.id), resumeAt);
      }
      return;
    }

    if (ytPlayerRef.current && typeof ytPlayerRef.current.pauseVideo === 'function') {
      ytPlayerRef.current.pauseVideo();
    }

    let url = '';

    if (s.source === 'soundcloud') {
      const toastId = toast.loading('Loading SoundCloud Stream...');
      try {
        url = await APIs.soundcloud.getStreamUrl(s.id);
        toast.dismiss(toastId);
        if (request !== playbackRequest.current) return;
        if (!url) throw new Error('No stream found');
      } catch (e) {
        toast.dismiss(toastId);
        if (request !== playbackRequest.current) return;
        audioRef.current.pause();
        setPlayError(true);
        setIsPlaying(false);
        toast.error('SoundCloud could not play this track.');
        return;
      }
    } else url = audioSource(s, quality)?.url || '';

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
    if (next !== 'Premium' && source.quality !== next) {
      toast('That quality isn’t available for this song. Using the best available version.');
    }
    const element = audioRef.current;
    if (element.src === source.url || element.getAttribute('src') === source.url) return;
    const resume = !element.paused;
    const at = element.currentTime;
    ++playbackRequest.current;
    element.src = source.url;
    setBufferProgress(0);
    if (at > 0) seekWhenReady(element, at);
    if (resume) playAudio(element);
  };

  const togglePlay = () => {
    if (!currentSong || adOpen.current) return; // keys and media buttons do nothing while an ad is showing
    if ((pendingLoad.current || playError) && currentSong) {
      playSong(queue, qIndex);
      return;
    } // restored from last visit: load it now
    if (currentSong?.source === 'youtube') {
      if (isPlaying) ytPlayerRef.current?.pauseVideo();
      else ytPlayerRef.current?.playVideo();
    } else {
      if (audioRef.current.paused) playAudio(audioRef.current);
      else {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    }
  };

  const toggleRepeat = () => {
    setRepeatMode((prev) => (prev === 'none' ? 'all' : prev === 'all' ? 'one' : 'none'));
    toast(repeatMode === 'none' ? 'Repeat All' : repeatMode === 'all' ? 'Repeat One' : 'Repeat Off');
  };

  const toggleShuffle = () => {
    setIsShuffle(!isShuffle);
    toast(!isShuffle ? 'Shuffle On' : 'Shuffle Off');
  };

  const moveInQueue = (from: number, to: number) => dispatch({ type: 'move', from, to });

  const removeFromQueue = (idx: number) => {
    if (!queue[idx]) return;
    dispatch({ type: 'remove', index: idx });
    const next = queue.filter((_, i) => i !== idx);
    if (idx !== qIndex) return;
    ++playbackRequest.current;
    audioRef.current.pause();
    altAudioRef.current.pause();
    ytPlayerRef.current?.pauseVideo?.();
    setProgress(0);
    setBufferProgress(0);
    setIsPlaying(false);
    const at = Math.min(idx, next.length - 1);

    pendingLoad.current = false;
    pendingSeek.current = 0;
    if (!next.length) {
      onEmpty();
      setDuration(0);
      clearResume(user?.uid);
    } else if (isPlaying) {
      playSong(next, at);
    } else {
      pendingLoad.current = true;
      setPlayError(false);
      setDuration(playableTime(next[at]));
    }
  };

  const onTrackEndRef = useRef(() => {});
  useEffect(() => {
    onTrackEndRef.current = () => {
      flushListen(true);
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
        setIsPlaying(false);
      }
    };
  }, [queue, qIndex, repeatMode, isShuffle, currentSong, quality, ytReady]);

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
  }, [qIndex, queue, quality]);

  useEffect(() => {
    if (isPlaying && currentSong?.source === 'youtube') {
      ytProgressInterval.current = setInterval(() => {
        if (ytPlayerRef.current && typeof ytPlayerRef.current.getCurrentTime === 'function') {
          const dur = ytPlayerRef.current.getDuration() || 0;
          setProgress(ytPlayerRef.current.getCurrentTime());
          setDuration(dur);
          setBufferProgress((ytPlayerRef.current.getVideoLoadedFraction() || 0) * dur);
        }
      }, 1000);
    } else {
      clearInterval(ytProgressInterval.current);
    }
    return () => clearInterval(ytProgressInterval.current);
  }, [isPlaying, currentSong]);

  useMediaSession(currentSong, {
    playing: isPlaying,
    toggle: togglePlay,
    previous: () => playSong(queue, qIndex - 1),
    next: () => playSong(queue, qIndex + 1),
  });
  useEffect(() => {
    document.title = currentSong ? `${getName(currentSong)} • Void` : 'Void Music';
  }, [currentSong]);

  const [speed, setSpeed] = useState(1);
  const [muted, setMuted] = useState(false);
  const [sleepMin, setSleepMin] = useState(0);

  // Sleep timer
  useEffect(() => {
    if (!sleepMin) return;
    const t = setTimeout(() => {
      audioRef.current.pause();
      ytPlayerRef.current?.pauseVideo?.();
      setIsPlaying(false);
      setSleepMin(0);
      toast('Sleep timer ended. Playback paused.');
    }, sleepMin * 60000);
    return () => clearTimeout(t);
  }, [sleepMin]);

  const applySleep = (m: number) => {
    setSleepMin(m);
    toast(m ? `Playback pauses in ${m} min` : 'Sleep timer off');
  };
  const applySpeed = (s: number) => {
    setSpeed(s);
    audioRef.current.playbackRate = s;
    audioRef.current.defaultPlaybackRate = s;
    ytPlayerRef.current?.setPlaybackRate?.(s);
  };
  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    audioRef.current.muted = m;
    const y = ytPlayerRef.current;
    if (y?.mute) m ? y.mute() : y.unMute();
  };
  const changeVol = (v: number) => {
    setVolume(v);
    audioRef.current.volume = v;
    ytPlayerRef.current?.setVolume?.(v * 100);
    if (muted && v > 0) toggleMute();
  };
  const seekTo = (t: number) => {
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
  const playNext = (s: Track) => {
    if (!currentSong) return playSong([s], 0);
    dispatch({ type: 'insert', song: s, next: true });
    toast.success('Plays next');
  };
  const addToQueue = (s: Track) => {
    if (!currentSong) return playSong([s], 0);
    dispatch({ type: 'insert', song: s, next: false });
    toast.success('Added to queue');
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
  const altAudioRef = useAudioElement();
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
      if (a.buffered.length > 0) setBufferProgress(a.buffered.end(a.buffered.length - 1));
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
  crossRef.current.secs = sound.crossfade;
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
    if (state.uid && state.song) saveResume(state.uid, state);
  };
  const handoff = useHandoff({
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
    if (!user || restoredFor.current === user.uid) return;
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
    setVolume(r.volume);
    audioRef.current.volume = r.volume;
    pendingLoad.current = true;
    pendingSeek.current = r.position; // nothing is loaded until you press play
  }, [user?.uid]);

  // ───────── Ads (appear once public/ads.json lists at least one) ─────────
  const adGate = useRef<ReturnType<typeof createAdGate> | null>(null);
  const adCfg = useRef<{ every: number; ads: Ad[] }>({ every: 5, ads: [] });
  const adOpen = useRef(false);
  const pendingAd = useRef<PlayRequest | null>(null);
  const [ad, setAd] = useState<Ad | null>(null);
  useEffect(() => {
    loadAds(`${import.meta.env.BASE_URL}ads.json`).then((c) => {
      adCfg.current = c;
      adGate.current?.setEvery(c.every);
    });
  }, []);
  useEffect(() => {
    adGate.current = user ? createAdGate(`void_ad_${user.uid}`, { every: adCfg.current.every }) : null;
  }, [user?.uid]);
  const adDue = () => !!adGate.current && !adOpen.current && adGate.current.due() && adCfg.current.ads.length > 0;
  const openAd = (pending: PlayRequest) => {
    try {
      audioRef.current.pause();
      ytPlayerRef.current?.pauseVideo?.();
    } catch {
      /* player not ready */
    }
    setIsPlaying(false);
    adOpen.current = true;
    pendingAd.current = pending;
    adGate.current?.reset();
    const next = pickAd(adCfg.current.ads, sessionStorage.getItem('void_last_ad'));
    sessionStorage.setItem('void_last_ad', next.id);
    setAd(next);
  };
  const finishAd = () => {
    const p = pendingAd.current;
    adOpen.current = false;
    pendingAd.current = null;
    setAd(null);
    if (p) playSong(p.list, p.idx, { ...p.opts, afterAd: true });
  };

  const { flushListen, yearWrites } = useListeningStats({
    uid: user.uid,
    currentSong,
    isPlaying,
    buffering,
    playError,
    stats,
    setStats,
    active,
    onPlay: () => adGate.current?.bump(),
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
    bufferProgress,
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
    playSong,
    handleQualityChange,
    togglePlay,
    toggleRepeat,
    toggleShuffle,
    moveInQueue,
    removeFromQueue,
    playNext,
    addToQueue,
    playShuffled,
    handoff,
    ad,
    finishAd,
    prepareSignOut,
  };
}
export type Player = ReturnType<typeof usePlayer>;
