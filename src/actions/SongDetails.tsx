import { getDesc, formatTime, decode } from '../domain/display';
import { sameTrack, unavailable, playableTime } from '../domain/tracks';
import { creditsOf, albumOf } from '../domain/metadata';
import type { Track } from '../domain/music';
import type { Player } from '../player/usePlayer';
import { sourceName, trackNote } from '../catalog/labels';
import Lyrics from '../player/Lyrics';
import { useLyrics } from '../player/useLyrics';
import { Ic } from '../ui/icons';

export function SongDetails({ player, song }: { player: Player; song: Track }) {
  const playing = sameTrack(player.currentSong, song);
  const { lyricsData, retryLyrics } = useLyrics(song, true);
  const time = playableTime(song);
  return (
    <div className="song-details">
      <p>
        {[
          decode(albumOf(song)?.name || ''),
          song.year,
          song.language,
          sourceName(song),
          trackNote(song),
          time ? formatTime(time) : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {creditsOf(song).map((person) => (
        <div className="song-credit" key={person.name}>
          <b>{decode(person.name)}</b>
          <small>{person.role}</small>
        </div>
      ))}
      <button
        className="btn pri"
        disabled={unavailable(song)}
        onClick={() => (playing ? player.togglePlay() : player.playSong([song], 0))}
      >
        {playing && player.isPlaying ? (
          <>
            <Ic.pause s={16} />
            Pause
          </>
        ) : (
          <>
            <Ic.play s={16} />
            Play song
          </>
        )}
      </button>
      <h3>Lyrics</h3>
      <div className="panel-body" aria-label={'Lyrics for ' + getDesc(song)}>
        <Lyrics
          data={lyricsData}
          time={playing ? player.progress : -1}
          canSeek={playing}
          onSeek={player.seekTo}
          onRetry={retryLyrics}
        />
      </div>
    </div>
  );
}
