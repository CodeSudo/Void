import { usePages } from '../ui/usePages';
import { SHARE_MAX } from '../domain/userdata';
import { isGroup } from '../domain/music';
import { Ic } from '../ui/icons';
import { getName, getDesc, getImg } from '../domain/display';
import { unavailable } from '../domain/tracks';
import type { Player } from '../player/usePlayer';
import type { AppProps } from '../app/types';
import type { CollectionActions } from '../library/useCollectionActions';
import type { Sharing } from '../library/useSharing';
import type { Selection } from './useSelection';
import type { TrackRow } from '../library/TrackRow';
import { skeleton } from './Cards';

interface Props {
  user: AppProps['user'];
  collection: CollectionActions;
  shares: Sharing;
  selection: Selection;
  player: Player;
  row: TrackRow;
  back: () => void;
}
export function DetailsPage({ user, collection, shares, selection, player, row, back }: Props) {
  const { selectedItem, loading, custom, detailsSongs } = selection;
  const { playSong, playShuffled } = player;
  const { rooms, openNewPlaylist, savingPlaylist, setDeleteTarget, removeFromPlaylist } = collection;
  const { sharing, sharePlaylist, saveShared } = shares;
  const page = usePages(detailsSongs.length, 'Playlist songs');
  if (!selectedItem) return null;
  const isCustom = !!custom;

  return (
    <>
      <button className="back" onClick={back}>
        <Ic.back s={18} />
        Back
      </button>
      <div className="detail">
        <aside>
          <img src={getImg(selectedItem.image || detailsSongs[0]?.image)} alt="" />
          <h1 className="h1">{getName(selectedItem)}</h1>
          <p className="sub">
            {selectedItem.shared
              ? `Shared with you, ${detailsSongs.length} songs`
              : selectedItem.songs
                ? `${detailsSongs.length} songs`
                : getDesc(selectedItem)}
          </p>
          <div className="acts">
            <button
              className="btn pri"
              disabled={!detailsSongs.some((song) => !unavailable(song))}
              onClick={() =>
                playSong(
                  detailsSongs.filter((song) => !unavailable(song)),
                  0,
                )
              }
            >
              <Ic.play s={18} />
              Play
            </button>
            <button className="btn" disabled={!detailsSongs.length} onClick={() => playShuffled(detailsSongs)}>
              <Ic.shuffle s={18} />
              Shuffle
            </button>
            {custom && isGroup(custom) && (
              <button className="btn" onClick={() => rooms.manage(custom.groupId)}>
                <Ic.share s={18} />
                {custom.ownerUid === user.uid ? 'Manage invites' : 'Members'} ({custom.members.length})
              </button>
            )}
            {isCustom && !isGroup(custom) && (
              <button
                className="btn"
                onClick={() =>
                  openNewPlaylist(detailsSongs, false, true, custom.name.slice(0, 104) + ' · Together')
                }
              >
                Collaborative copy
              </button>
            )}
            {isCustom && !isGroup(custom) && (
              <button
                className="btn"
                disabled={sharing || !detailsSongs.length}
                onClick={() => sharePlaylist(custom)}
              >
                <Ic.share s={18} />
                {detailsSongs.length > SHARE_MAX ? 'Share first ' + SHARE_MAX : 'Share'}
              </button>
            )}
            {selectedItem.mix && (
              <button
                className="btn"
                onClick={() => openNewPlaylist(detailsSongs, false, false, selectedItem.name)}
              >
                <Ic.plus s={18} />
                Save mix
              </button>
            )}
            {selectedItem.shared && (
              <button className="btn" disabled={!detailsSongs.length} onClick={saveShared}>
                <Ic.plus s={18} />
                Save to my library
              </button>
            )}
            {isCustom && (!isGroup(custom) || custom.ownerUid === user.uid) && (
              <button className="btn danger" disabled={savingPlaylist} onClick={() => setDeleteTarget(custom)}>
                <Ic.trash s={18} />
                Delete
              </button>
            )}
          </div>
        </aside>
        <div>
          {loading && !isCustom && !selectedItem.mix ? (
            skeleton(4)
          ) : detailsSongs.length ? (
            <>
              {page.controls}
              <div className="rows one">
                {detailsSongs
                  .slice(page.start, page.end)
                  .map((s, i) =>
                    row(
                      s,
                      page.start + i,
                      detailsSongs,
                      isCustom ? { remove: (song, index) => removeFromPlaylist(custom, song, index) } : {},
                    ),
                  )}
              </div>
              {page.controls}
            </>
          ) : (
            <p className="empty">No songs here yet. Use the plus button on any song to add it to this playlist.</p>
          )}
        </div>
      </div>
    </>
  );
}
