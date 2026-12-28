import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';

export function usePlaybackControls(
  audioRef: React.MutableRefObject<HTMLAudioElement>,
  ytPlayerRef: React.RefObject<YT.Player>,
  setIsPlaying: (playing: boolean) => void,
) {
  const [volume, setVolume] = useState(1);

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

  return { volume, speed, muted, sleepMin, applySleep, applySpeed, toggleMute, changeVol };
}
