import { whyThisSong } from '../library/picks';
import { TasteControl } from '../library/TasteControl';
import type { SharedQueue } from '../player/useRoomQueue';
import { recording } from '../catalog/versions';
import { useLayoutEffect, useRef, useState } from 'react';
import { Ic, type IconName } from '../ui/icons';
import { useDialogFocus } from '../ui/Modal';
import { decode, getName, getImg, getDesc } from '../domain/display';
import { sameTrack, unavailable } from '../domain/tracks';
import { creditsOf, albumOf } from '../domain/metadata';
import { hasQualityOptions, audioSource } from '../domain/quality';
import type { Selection } from '../catalog/useSelection';
import type { Search } from '../catalog/useSearch';
import type { CollectionActions } from '../library/useCollectionActions';
import type { Personal } from '../library/usePersonal';
import type { Player } from '../player/usePlayer';
import { SongDetails } from './SongDetails';
import { QualitySelector } from './QualitySelector';
import { MusicCard } from '../social/MusicCard';
import { songCard } from '../social/cardArt';
import { PlaylistNote } from '../library/PlaylistNote';
import { ShareSong } from './ShareSong';
import { ReportSong } from './ReportSong';
import { useActions, type SongTarget } from './useSongActions';

interface Props {
  shared: SharedQueue;
  uid: string;
  target: SongTarget;
  selection: Selection;
  search: Search;
  collection: CollectionActions;
  personal: Personal;
  player: Player;
  exitPlayer(): void;
}
export function SongMenu({
  shared,
  uid,
  target,
  selection,
  search,
  collection,
  personal,
  player,
  exitPlayer,
}: Props) {
  const { song, anchor, queue, index, remove } = target;
  const { open, toggle, selected } = useActions();
  const [page, setPage] = useState(target.details ? 'Song details & lyrics' : '');
  const box = useRef<HTMLDivElement>(null);
  const touch = useRef<number>();
  const close = () => open((current) => (current === target ? null : current));
  const dismiss = () => (page && !target.details ? setPage('') : close());
  useDialogFocus(box, true, dismiss);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const position = () => {
      const { offsetWidth: w, offsetHeight: h } = el;
      el.style.left =
        Math.max(
          12,
          Math.min(window.innerWidth - w - 12, anchor ? anchor.right - w : (window.innerWidth - w) / 2),
        ) + 'px';
      el.style.top =
        Math.max(
          12,
          Math.min(window.innerHeight - h - 12, anchor ? anchor.bottom + 6 : (window.innerHeight - h) / 2),
        ) + 'px';
    };
    position();
    el.scrollTop = 0;
    el.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
    window.addEventListener('resize', position);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(position) : null;
    observer?.observe(el);
    return () => {
      window.removeEventListener('resize', position);
      observer?.disconnect();
    };
  }, [page, anchor]);
  const album = albumOf(song);
  const hidden = !personal.visible(song);
  const pinned = personal.pinned.some((item) => sameTrack(item, song));
  const liked = collection.isLiked(song);
  const pick = whyThisSong(song);
  const choice = selected.some((s) => sameTrack(s, song));
  const disabled = unavailable(song);
  const saavn = !song.source || song.source === 'saavn';
  const act = (
    icon: IconName,
    title: string,
    run: () => unknown,
    options: { sub?: boolean; disabled?: boolean; first?: boolean; hint?: string } = {},
  ) => {
    const Icon = Ic[icon];
    return (
      <button
        key={title}
        className="song-action"
        disabled={options.disabled}
        data-first={options.first || undefined}
        onClick={() => {
          if (!options.sub) close();
          run();
        }}
      >
        <Icon s={18} />
        <span>{title}</span>
        {options.hint && <small>{options.hint}</small>}
        {options.sub && <Ic.down className="more-arrow" s={16} />}
      </button>
    );
  };
  const sub = (icon: IconName, title: string, hint?: string) =>
    act(icon, title, () => setPage(title), { sub: true, hint });
  return (
    <div
      className="song-layer"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="song-heading"
        tabIndex={-1}
        className={'song-sheet' + (page ? ' subpage' : '')}
        onKeyDown={(e) => {
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || (page && page !== 'Music quality'))
            return;
          const items = Array.from(
            box.current!.querySelectorAll<HTMLButtonElement>('.song-action:not(:disabled)'),
          );
          if (!items.length) return;
          e.preventDefault();
          const i = items.indexOf(document.activeElement as HTMLButtonElement);
          items[
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? items.length - 1
                : (i + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length
          ].focus();
        }}
      >
        <header
          className="song-header"
          onTouchStart={(e) => (touch.current = e.touches[0].clientY)}
          onTouchEnd={(e) => {
            if (touch.current != null && e.changedTouches[0].clientY - touch.current > 65) close();
          }}
        >
          {page ? (
            <button data-first aria-label="Back to song actions" onClick={() => setPage('')}>
              <Ic.back />
            </button>
          ) : (
            <img src={getImg(song.image)} alt="" />
          )}
          <span className="meta">
            <b id="song-heading">{page || getName(song)}</b>
            <small>{page ? getName(song) : getDesc(song) || 'Song'}</small>
          </span>
          <button aria-label="Close song menu" onClick={close}>
            <Ic.x s={19} />
          </button>
        </header>
        <div className="song-content">
          {page === 'Song details & lyrics' ? (
            <SongDetails player={player} song={song} />
          ) : page === 'Playlist note' && target.playlistNote ? (
            <PlaylistNote target={target.playlistNote} uid={uid} close={close} />
          ) : page === 'Share' ? (
            <>
              <ShareSong song={song} />
              {sub('disc', 'Create music card')}
            </>
          ) : page === 'Create music card' ? (
            <MusicCard content={songCard(song)} />
          ) : page === 'Music quality' ? (
            <QualitySelector song={song} player={player} />
          ) : page === 'Why this song?' && pick ? (
            <div className="why-pick">
              <strong>{pick.mix}</strong>
              <p>{pick.reason}</p>
              <TasteControl personal={personal} />
              {sub('tune', 'Recommendations')}
            </div>
          ) : page === 'Recommendations' ? (
            <>
              <p className="hint">
                Adjust mixes, radio and autoplay on this device. You can still find and play these songs.
              </p>
              {act(
                hidden ? 'eye' : 'eyeOff',
                hidden ? 'Allow song in recommendations' : 'Exclude song from recommendations',
                () => personal.toggleHidden(song),
              )}
              {creditsOf(song).map((person) =>
                act(
                  'user',
                  (personal.snoozed(person) ? 'Unsnooze ' : 'Snooze ') + decode(person.name),
                  () => personal.toggleSnooze(person),
                  { hint: personal.snoozed(person) ? '' : '30 days' },
                ),
              )}
            </>
          ) : page === 'Report an issue' ? (
            <ReportSong song={song} uid={uid} close={close} />
          ) : (
            <>
              {act('heart', liked ? 'Remove from library' : 'Save to library', () => collection.toggleLike(song), {
                first: true,
                hint: 'Liked songs',
              })}
              {act('plus', 'Add to playlist', () => collection.setSongsToAdd([song]))}
              {shared.board?.accepting &&
                act('radio', 'Request in room', () => shared.request(song), { disabled: shared.busy })}
              {act('next', 'Play next', () => player.playNext(song), { disabled })}
              {act('queue', 'Add to queue', () => player.addToQueue(song), { disabled })}
              {pick && sub('star', 'Why this song?')}
              {sub('share', 'Share')}
              {target.playlistNote && sub('music', 'Playlist note')}
              {target.repair &&
                act('search', 'Find replacement', target.repair, { disabled: collection.savingPlaylist })}
              {remove && act('trash', 'Remove from playlist', remove, { disabled: collection.savingPlaylist })}
              {queue &&
                index != null &&
                act('trash', 'Remove from queue', () => player.removeFromQueue(index), {
                  disabled: queue !== player.queue,
                })}
              <hr />
              {sub('mic', 'Song details & lyrics')}
              {act('search', 'Find other versions', () => {
                exitPlayer();
                void search.doSearch(recording(getName(song)).name);
              })}
              {album &&
                act(
                  'disc',
                  'More from album',
                  () => {
                    exitPlayer();
                    if (saavn && album.id)
                      selection.handleCardClick(
                        { id: album.id, name: album.name || 'Album', image: song.image },
                        'album',
                      );
                    else search.doSearch(decode(album.name || song.name));
                  },
                  { hint: decode(album.name) },
                )}
              {creditsOf(song).map((person) =>
                act(
                  'user',
                  'More from ' + decode(person.name),
                  () => {
                    exitPlayer();
                    if (saavn) selection.openArtist({ id: person.id, name: decode(person.name) });
                    else search.doSearch(decode(person.name));
                  },
                  { hint: person.role === 'Artist' ? '' : person.role },
                ),
              )}
              {act('radio', 'Start song radio', () => player.startRadio(song), { disabled })}
              <hr />
              {hasQualityOptions(song) ? (
                sub('volume', 'Music quality', audioSource(song, player.quality)?.quality)
              ) : (
                <p className="fixed-quality">
                  <Ic.volume s={17} />
                  Automatic quality
                </p>
              )}
              {act('pin', pinned ? 'Unpin song' : 'Pin song', () => personal.togglePin(song))}
              {act(
                'select',
                choice ? 'Deselect song' : 'Select songs',
                () => {
                  exitPlayer();
                  toggle(song);
                },
                { disabled },
              )}
              {sub(hidden ? 'eye' : 'eyeOff', 'Recommendations', hidden ? 'Excluded' : '')}
              {sub('alert', 'Report an issue')}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
