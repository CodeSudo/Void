import { useEffect, useRef, useState } from 'react';
import { videoIssue, type PlaybackIssue } from './playbackIssue';
import type { Track } from '../domain/music';

interface VideoOptions {
  onPlaying(): void;
  currentSong: Track | null;
  currentSongRef: React.RefObject<Track>;
  isPlaying: boolean;
  onTrackEndRef: React.MutableRefObject<() => void>;
  setIsPlaying(playing: boolean): void;
  setIssue(issue: PlaybackIssue | null): void;
  setBuffering(buffering: boolean): void;
  setProgress(seconds: number): void;
  setDuration(seconds: number): void;
}

// Keep SDK callbacks scoped to the active player, including after an account change.
export function useYouTubePlayer({
  onPlaying,
  currentSong,
  currentSongRef,
  isPlaying,
  onTrackEndRef,
  setIsPlaying,
  setIssue,
  setBuffering,
  setProgress,
  setDuration,
}: VideoOptions) {
  const ytPlayerRef = useRef<YT.Player | null>(null);

  const [ytReady, setYtReady] = useState(false);
  const reconnect = useRef(() => {});
  const fail = (issue: PlaybackIssue) => {
    setIssue(issue);
    setIsPlaying(false);
    setBuffering(false);
  };
  function current(target: YT.Player) {
    if (target !== ytPlayerRef.current || currentSongRef.current?.source !== 'youtube') return false;
    const id = target.getVideoData?.()?.video_id;
    return !id || id === String(currentSongRef.current.id);
  }

  const initYTPlayer = (videoId = '', start = 0) => {
    setYtReady(false);
    if (ytPlayerRef.current && typeof ytPlayerRef.current.destroy === 'function') {
      try {
        ytPlayerRef.current.destroy();
      } catch {
        /* already detached */
      }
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
          if (!current(event.target)) return;
          if (event.data === window.YT.PlayerState.PLAYING) {
            onPlaying();
            setIssue(null);
            setBuffering(false);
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
          if (current(event.target)) fail(videoIssue(event.data));
        },
        onAutoplayBlocked: (event) => {
          if (current(event.target)) fail('blocked');
        },
      },
    });
  };

  useEffect(() => {
    const ready = () => {
      if (!ytPlayerRef.current) initYTPlayer();
    };
    const connect = () => {
      if (navigator.onLine === false) return;
      if (window.YT?.Player) {
        ready();
        return;
      }
      window.onYouTubeIframeAPIReady = ready;
      const src = 'https://www.youtube.com/iframe_api';
      if (!document.querySelector(`script[src="${src}"]`)) {
        const tag = document.createElement('script');
        tag.src = src;
        tag.onerror = () => tag.remove();
        document.head.appendChild(tag);
      }
    };
    reconnect.current = connect;
    connect();
    window.addEventListener('online', connect);
    return () => {
      window.removeEventListener('online', connect);
      if (window.onYouTubeIframeAPIReady === ready) delete window.onYouTubeIframeAPIReady;
      ytPlayerRef.current?.destroy?.();
      ytPlayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isPlaying || currentSong?.source !== 'youtube') return;
    const timer = setInterval(() => {
      const player = ytPlayerRef.current;
      if (!player?.getCurrentTime) return;
      setProgress(player.getCurrentTime());
      setDuration(player.getDuration() || 0);
    }, 1000);
    return () => clearInterval(timer);
  }, [isPlaying, currentSong, setProgress, setDuration]);

  const startVideo = (videoId: string, startSeconds: number) => {
    if (!window.YT?.Player) {
      reconnect.current();
      fail('player');
      return;
    }
    try {
      const player = ytPlayerRef.current;
      if (ytReady && player?.loadVideoById) {
        player.loadVideoById({ videoId, startSeconds });
        player.playVideo();
      } else initYTPlayer(videoId, startSeconds);
    } catch {
      setYtReady(false);
      fail('player');
    }
  };
  return { ytPlayerRef, ytReady, startVideo };
}
