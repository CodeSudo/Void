import { suggested } from './shuffle';
import { PlayerTabs } from './PlayerTabs';
import { useSwipe } from './useSwipe';
import { RoomButton } from './RoomControls';
import type { RoomControls } from './useRoom';
import { SongButton } from '../actions/SongButton';
import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { Ic } from '../ui/icons';
import Wave from './Wave';
import { useDialogFocus } from '../ui/Modal';
import Lyrics from './Lyrics';
import { useLyrics } from './useLyrics';
import { getName, getDesc, getImg, formatTime } from '../domain/display';
import { playableTime } from '../domain/tracks';
import { readSetting, writeSetting } from '../library/library';
import MiniPlayer from './MiniPlayer';
import QueueList from './QueueList';
import type { Player } from './usePlayer';
import type { CollectionActions } from '../library/useCollectionActions';
import type { Selection } from '../catalog/useSelection';
import { subtitle, trackNote } from '../catalog/labels';
import { SPEEDS, SLEEP } from './controls';

export type PlayerPanel = 'queue' | 'lyrics' | 'full';
interface Props {
  panel: PlayerPanel;
  setPanel(p: PlayerPanel): void;
  player: Player;
  roomControls?: RoomControls;
  collection: CollectionActions;
  selection: Selection;
  theaterMode: boolean;
  setTheaterMode: (open: boolean) => void;
  mini: boolean;
  setMini: (open: boolean) => void;
  pop: boolean;
  setPop: (open: boolean) => void;
}
export function NowPlaying({
  panel,
  setPanel,
  roomControls,
  player,
  collection,
  selection,
  theaterMode,
  setTheaterMode,
  mini,
  setMini,
  pop,
  setPop,
}: Props) {
  const {
    queue,
    qIndex,
    currentSong,
    isPlaying,
    playError,
    buffering,
    progress,
    duration,
    isShuffle,
    repeatMode,
    volume,
    speed,
    muted,
    sleepMin,
    applySleep,
    applySpeed,
    toggleMute,
    changeVol,
    seekTo,
    playSong,
    togglePlay,
    toggleRepeat,
    toggleShuffle,
    moveInQueue,
    removeFromQueue,
  } = player;
  const { openArtistOf } = selection;
  const { isLiked, toggleLike, openNewPlaylist } = collection;
  const full = panel === 'full' && theaterMode;
  const [textSize, setTextSize] = useState(() => {
    const size = Number(readSetting('void_lyrics_size'));
    return Number.isInteger(size) && size >= 20 && size <= 56 ? size : 32;
  });
  const resizeLyrics = (delta: number) => {
    const size = Math.max(20, Math.min(56, textSize + delta));
    setTextSize(size);
    writeSetting('void_lyrics_size', String(size));
  };
  const expand = () => {
    if (currentSong) {
      setTheaterMode(true);
      setPop(false);
    }
  };
  const swipe = useSwipe(
    () => playSong(queue, qIndex - 1),
    () => playSong(queue, qIndex + 1),
    expand,
  );
  const openPanel = (p: PlayerPanel) => {
    setTheaterMode(true);
    setPanel(p);
    setPop(true);
  };
  const { lyricsData, retryLyrics } = useLyrics(currentSong, panel !== 'queue' && theaterMode);

  const [miniPos, setMiniPos] = useState(() => {
    try {
      const p = JSON.parse(readSetting('void_mini_pos') || '{}');
      return { x: +p.x || 0, y: +p.y || 0 };
    } catch {
      return { x: 0, y: 0 };
    }
  });

  useEffect(() => {
    writeSetting('void_mini_pos', JSON.stringify(miniPos));
  }, [miniPos]);
  useEffect(() => {
    const reset = () => setMiniPos({ x: 0, y: 0 });
    window.addEventListener('resize', reset);
    return () => window.removeEventListener('resize', reset);
  }, []);

  const playerDialog = useRef<HTMLElement>(null);
  const closePlayer = () => {
    if (full) {
      setPanel('lyrics');
      return;
    }
    setTheaterMode(false);
    setPop(false);
  };
  useDialogFocus(playerDialog, theaterMode, closePlayer);
  const wasFull = useRef(false);
  useLayoutEffect(() => {
    // Restore focus in the closing commit, before a later shortcut can move it.
    if (wasFull.current && !full && theaterMode && panel === 'lyrics')
      playerDialog.current?.querySelector<HTMLButtonElement>('.lyrics-expand')?.focus();
    wasFull.current = full;
  }, [full, theaterMode, panel]);
  useEffect(() => {
    if (full) playerDialog.current?.querySelector<HTMLButtonElement>('.np-close')?.focus();
    if (!theaterMode && panel === 'full') setPanel('lyrics');
  }, [full, theaterMode, panel, setPanel]);

  const pct = duration ? (progress / duration) * 100 : 0;

  const liveLiked = currentSong && isLiked(currentSong);
  const busy = buffering && isPlaying && !playError;

  const ctl = (
    <div className="ctl">
      <button
        className={isShuffle ? 'on' : ''}
        aria-label="Shuffle"
        aria-pressed={isShuffle}
        onClick={toggleShuffle}
      >
        <Ic.shuffle s={19} />
      </button>
      <button aria-label="Previous" disabled={qIndex <= 0} onClick={() => playSong(queue, qIndex - 1)}>
        <Ic.prev s={20} />
      </button>
      <button
        className={`play${busy ? ' busy' : ''}`}
        aria-busy={busy}
        aria-label={isPlaying ? 'Pause' : 'Play'}
        onClick={togglePlay}
      >
        {isPlaying ? <Ic.pause s={22} /> : <Ic.play s={22} />}
      </button>
      <button aria-label="Next" disabled={qIndex + 1 >= queue.length} onClick={() => playSong(queue, qIndex + 1)}>
        <Ic.next s={20} />
      </button>
      <button
        className={repeatMode !== 'none' ? 'on' : ''}
        aria-label={`Repeat: ${repeatMode}`}
        onClick={toggleRepeat}
      >
        <Ic.repeat s={19} />
        {repeatMode === 'one' && <sup>1</sup>}
      </button>
    </div>
  );

  const scrub = (
    <div className="wave-row">
      <span>{formatTime(progress)}</span>
      <Wave
        id={currentSong?.id}
        progress={progress}
        duration={duration}
        onSeek={seekTo}
        valueText={`${formatTime(progress)} of ${formatTime(duration)}`}
      />
      <span>{formatTime(duration)}</span>
    </div>
  );

  const vol = muted ? 0 : volume;

  return (
    <>
      {/* Dock */}
      {currentSong && (
        <div className="dock" data-song>
          <span className={`sticker ${isPlaying ? 's-mint' : 's-peach'}`}>{isPlaying ? 'Playing' : 'Paused'}</span>
          <i className="dock-line" style={{ width: `${pct}%` }} />
          <button className="dock-track" {...swipe} onClick={expand} aria-label="Open now playing">
            <img src={getImg(currentSong.image)} alt="" />
            <span className="meta">
              <b>{getName(currentSong)}</b>
              <small className={playError ? 'err' : ''}>
                {playError ? player.failureMessage : subtitle(currentSong)}
              </small>
            </span>
          </button>
          <div className="dock-center">
            {ctl}
            {scrub}
          </div>
          <div className="dock-right">
            <SongButton song={currentSong} />
            <button
              className={liveLiked ? 'on' : ''}
              aria-pressed={!!liveLiked}
              aria-label="Like"
              onClick={() => toggleLike(currentSong)}
            >
              <Ic.heart s={19} fill={liveLiked} />
            </button>
            <button aria-label="Lyrics" onClick={() => openPanel('lyrics')}>
              <Ic.mic s={19} />
            </button>
            <button aria-label="Queue" onClick={() => openPanel('queue')}>
              <Ic.queue s={19} />
            </button>
            <button className={muted ? 'on' : ''} aria-label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}>
              <Ic.volume s={19} />
            </button>
            <input
              className="scrub vol"
              type="range"
              aria-label="Volume"
              aria-valuetext={Math.round(vol * 100) + '%'}
              min="0"
              max="1"
              step="0.05"
              value={vol}
              style={{ '--p': `${vol * 100}%`, '--b': `${vol * 100}%` }}
              onChange={(e) => changeVol(+e.target.value)}
              onPointerUp={(e) => e.currentTarget.blur()}
            />
            <button aria-label="Open now playing" onClick={() => setTheaterMode(true)}>
              <Ic.expand s={19} />
            </button>
          </div>
          <div className="dock-m ctl">
            <SongButton song={currentSong} />
            <button
              className={`play${busy ? ' busy' : ''}`}
              aria-busy={busy}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              onClick={togglePlay}
            >
              {isPlaying ? <Ic.pause s={22} /> : <Ic.play s={22} />}
            </button>
            <button
              aria-label="Next"
              disabled={qIndex + 1 >= queue.length}
              onClick={() => playSong(queue, qIndex + 1)}
            >
              <Ic.next s={20} />
            </button>
          </div>
        </div>
      )}

      {mini && (
        <MiniPlayer
          song={currentSong}
          queue={queue}
          qIndex={qIndex}
          isPlaying={isPlaying}
          progress={progress}
          duration={duration}
          volume={muted ? 0 : volume}
          isShuffle={isShuffle}
          repeatMode={repeatMode}
          pos={miniPos}
          setPos={setMiniPos}
          h={{ name: getName, desc: subtitle, img: getImg, time: formatTime, playableTime }}
          onExpand={expand}
          onClose={() => setMini(false)}
          onToggle={togglePlay}
          onPrev={() => playSong(queue, qIndex - 1)}
          onNext={() => playSong(queue, qIndex + 1)}
          onSeek={seekTo}
          onVolume={changeVol}
          onMute={toggleMute}
          onShuffle={toggleShuffle}
          onRepeat={toggleRepeat}
          onPlayAt={(i) => playSong(queue, i)}
        />
      )}

      {/* Now playing */}
      <section
        ref={playerDialog}
        role="dialog"
        tabIndex={-1}
        aria-modal={theaterMode || undefined}
        inert={theaterMode ? undefined : ''}
        className={`np${theaterMode ? ' open' : ''}${pop ? ' pop' : ''}${full ? ' lyrics-full' : ''}${isPlaying ? ' sounding' : ''}`}
        style={{ '--lyric-size': textSize + 'px' }}
        aria-hidden={!theaterMode}
        aria-label="Now playing"
      >
        {theaterMode && currentSong?.image && (
          <div className="np-wash" aria-hidden="true">
            <img key={getImg(currentSong.image)} alt="" src={getImg(currentSong.image)} />
          </div>
        )}
        <button
          className="np-close"
          aria-label={full ? 'Exit fullscreen lyrics' : 'Close now playing'}
          onClick={closePlayer}
        >
          <Ic.down s={26} />
        </button>
        {currentSong && (
          <>
            <div className="np-stage" data-song>
              <div className="np-art" key={getImg(currentSong.image)}>
                <img src={getImg(currentSong.image)} alt="" />
                <span className={`sticker ${isPlaying ? 's-yellow' : 's-peach'}`}>
                  {isPlaying ? 'Now playing' : 'Paused'}
                </span>
              </div>
              <div className="np-title">
                <h2>{getName(currentSong)}</h2>
                <p>
                  {getDesc(currentSong) && (
                    <button
                      className="artist-link"
                      onClick={() => {
                        closePlayer();
                        openArtistOf(currentSong);
                      }}
                    >
                      {getDesc(currentSong)}
                    </button>
                  )}
                </p>
                {(currentSong.language || currentSong.year || trackNote(currentSong)) && (
                  <span className="source-tag">
                    {[currentSong.language, currentSong.year, trackNote(currentSong)].filter(Boolean).join(' · ')}
                  </span>
                )}
              </div>
              {playError && (
                <p className="np-err" role="alert">
                  <Ic.alert s={16} />
                  {player.failureMessage}
                  <button onClick={() => player.requestPlayback(true)}>Retry</button>
                  {player.lowerRetry && (
                    <button onClick={player.lowerRetry.run}>Try {player.lowerRetry.quality}</button>
                  )}
                  {qIndex + 1 < queue.length && (
                    <button onClick={() => playSong(queue, qIndex + 1)}>Skip to next</button>
                  )}
                </p>
              )}
              {scrub}
              <div className="big">{ctl}</div>
              <div className="np-tools">
                {roomControls && <RoomButton controls={roomControls} />}
                <SongButton song={currentSong} />
                <button
                  aria-label="Playback speed"
                  onClick={() => applySpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}
                >
                  {speed}×
                </button>
                <button
                  className={sleepMin ? 'on' : ''}
                  aria-label="Sleep timer"
                  onClick={() => applySleep(SLEEP[(SLEEP.indexOf(sleepMin) + 1) % SLEEP.length])}
                >
                  <Ic.moon s={17} />
                  {sleepMin ? `${sleepMin} min` : 'Sleep'}
                </button>
                <button className={liveLiked ? 'on' : ''} onClick={() => toggleLike(currentSong)}>
                  <Ic.heart s={17} fill={liveLiked} />
                  Like
                </button>
                <button onClick={() => openPanel('lyrics')}>
                  <Ic.mic s={17} />
                  Lyrics
                </button>
                <button onClick={() => openPanel('queue')}>
                  <Ic.queue s={17} />
                  Queue
                </button>
              </div>
            </div>
            <aside className="np-panel">
              {full ? (
                <header className="lyrics-heading">
                  <span>
                    <b>{getName(currentSong)}</b>
                    <small>{getDesc(currentSong)}</small>
                  </span>
                  <div role="group" aria-label="Lyrics text size">
                    <button aria-label="Smaller lyrics" disabled={textSize <= 20} onClick={() => resizeLyrics(-4)}>
                      A−
                    </button>
                    <button
                      className="reset-size"
                      aria-label={`Lyrics size ${textSize} pixels. Reset to 32`}
                      title="Reset lyrics size"
                      onClick={() => resizeLyrics(32 - textSize)}
                    >
                      {textSize}
                    </button>
                    <button aria-label="Larger lyrics" disabled={textSize >= 56} onClick={() => resizeLyrics(4)}>
                      A+
                    </button>
                  </div>
                </header>
              ) : (
                <PlayerTabs
                  panel={panel}
                  size={queue.length}
                  open={openPanel}
                  close={() => {
                    setPop(false);
                    playerDialog.current?.querySelector<HTMLButtonElement>('.np-close')?.focus();
                  }}
                />
              )}
              {panel === 'queue' && queue.length > 0 && (
                <div className="queue-save">
                  {player.edits.length > 0 && (
                    <>
                      <button className="chip" onClick={() => player.undoQueue()}>
                        <Ic.undo s={15} />
                        Undo
                      </button>
                      <details className="queue-history">
                        <summary>Queue history</summary>
                        {player.edits.map((edit, i) => (
                          <button key={i} onClick={() => player.undoQueue(i)}>
                            Undo {edit.label} · {edit.queue.length} tracks
                          </button>
                        ))}
                      </details>
                    </>
                  )}
                  <span>
                    {qIndex + 1} of {queue.length}
                  </span>
                  <button className="chip" onClick={() => openNewPlaylist(queue, true)}>
                    <Ic.plus s={16} />
                    Save as playlist
                  </button>
                </div>
              )}
              <div
                className="panel-body"
                key={panel}
                id="player-panel"
                role={full ? undefined : 'tabpanel'}
                aria-labelledby={full ? undefined : 'tab-' + panel}
                tabIndex={full ? undefined : 0}
              >
                {panel !== 'queue' ? (
                  <Lyrics
                    size={full ? textSize : undefined}
                    data={lyricsData}
                    time={progress}
                    canSeek
                    onSeek={seekTo}
                    onRetry={retryLyrics}
                  />
                ) : (
                  <QueueList
                    queue={queue}
                    index={qIndex}
                    playing={isPlaying}
                    name={getName}
                    image={getImg}
                    describe={(song) => (suggested(song) ? 'Suggested · ' : '') + subtitle(song)}
                    select={(i) => (i === qIndex ? togglePlay() : playSong(queue, i))}
                    move={moveInQueue}
                    remove={removeFromQueue}
                  />
                )}
              </div>
              {full && (
                <footer className="lyrics-transport">
                  {scrub}
                  {ctl}
                </footer>
              )}
            </aside>
          </>
        )}
      </section>
    </>
  );
}
