import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { readSong } from '../catalog/readSong';
import type { Selection } from '../catalog/useSelection';
import type { Account } from '../account/useAccountLibrary';
import type { Player } from '../player/usePlayer';
import type { Rank } from '../domain/userdata';
import { Ic } from '../ui/icons';
import { recapSongs } from './rankedTracks';

export type RecapActions = {
  account: Account;
  open: Selection['openLocal'];
  play: Player['playSong'];
};
export function RecapPlaylist({
  account,
  open,
  play,
  period,
  ranks,
}: RecapActions & { period: string; ranks: Record<string, Rank> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<AbortController>();
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = undefined;
    },
    [],
  );
  const build = async (start: boolean) => {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setBusy(true);
    setError('');
    const timer = setTimeout(() => request.abort(), 16000);
    try {
      const library = [
        ...account.likedSongs,
        ...account.userPlaylists.flatMap((p) => p.songs),
        ...account.history,
      ];
      const { songs, skipped } = await recapSongs(ranks, library, period, readSong, request.signal);
      if (active.current !== request) return;
      if (!songs.length) {
        setError('No ranked recordings could be loaded. Check your connection and try again.');
        return;
      }
      if (skipped)
        toast(skipped + (skipped === 1 ? ' recording was unavailable.' : ' recordings were unavailable.'));
      if (start) void play(songs, 0, { order: 'sequential' });
      else
        open({
          id: 'recap-' + period,
          name: period + ' recap',
          mix: true,
          songs,
          description: 'Your top songs, ranked by play count.',
          image: songs[0].image,
        });
    } catch {
      if (active.current === request) setError('Couldn’t load this playlist. Try again.');
    } finally {
      clearTimeout(timer);
      if (active.current === request) {
        active.current = undefined;
        setBusy(false);
      }
    }
  };
  return (
    <div className="recap-listen">
      <button className="btn pri" disabled={!account.device.online || busy} onClick={() => void build(true)}>
        <Ic.play s={16} />
        Play recap
      </button>
      <button className="btn" disabled={!account.device.online || busy} onClick={() => void build(false)}>
        <Ic.queue s={17} />
        View playlist
      </button>
      {(error || busy || !account.device.online) && (
        <span role="status" className="hint">
          {!account.device.online ? 'Connect to play this recap.' : busy ? 'Finding your top songs…' : error}
        </span>
      )}
    </div>
  );
}
