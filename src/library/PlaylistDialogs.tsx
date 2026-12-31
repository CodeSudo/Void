import { isGroup } from '../domain/music';
import { Ic } from '../ui/icons';
import Modal from '../ui/Modal';
import { getImg } from '../domain/display';
import { sameTrack } from '../domain/tracks';
import { GroupDialogs } from './Groups';
import SpotifyImport from './SpotifyImport';
import type { AppProps } from '../app/types';
import type { CollectionActions } from './useCollectionActions';
import type { Sharing } from './useSharing';
import type { Selection } from '../catalog/useSelection';

interface Props {
  user: AppProps['user'];
  collection: CollectionActions;
  shares: Sharing;
  selection: Selection;
}
export function PlaylistDialogs({ user, collection, shares, selection }: Props) {
  const {
    rooms,
    userPlaylists,
    importing,
    setImporting,
    playlistDraft,
    setPlaylistDraft,
    savingPlaylist,
    deleteTarget,
    setDeleteTarget,
    songsToAdd,
    setSongsToAdd,
    newPlaylistName,
    setNewPlaylistName,
    openNewPlaylist,
    createPlaylist,
    addToPlaylist,
    deletePlaylist,
    exitPlaylist,
    saveImport,
  } = collection;
  const { shareModal, setShareModal, stopSharing, copyLink } = shares;
  const { handleCardClick } = selection;

  return (
    <>
      <GroupDialogs
        rooms={rooms}
        uid={user.uid}
        copy={copyLink}
        open={(pl) => handleCardClick(pl, 'playlist_custom')}

        exit={exitPlaylist}
      />
      {importing && <SpotifyImport close={() => setImporting(false)} save={saveImport} />}
      {playlistDraft && (
        <Modal
          as="form"
          titleId="modal-new-h"
          onClose={() => !savingPlaylist && setPlaylistDraft(null)}
          onSubmit={(e) => {
            e.preventDefault();
            createPlaylist();
          }}
        >
          <h2 id="modal-new-h">{playlistDraft.fromQueue ? 'Save queue as playlist' : 'New playlist'}</h2>
          {playlistDraft.fromQueue && (
            <div className="playlist-preview">
              <div className="cover collage">
                {playlistDraft.songs.slice(0, 4).map((s, i) => (
                  <img key={i} src={getImg(s.image)} alt="" />
                ))}
              </div>
              <p>
                {playlistDraft.songs.length} {playlistDraft.songs.length === 1 ? 'song' : 'songs'} in queue order,
                including the current track.
              </p>
            </div>
          )}
          <input
            data-autofocus
            maxLength={playlistDraft.collaborative ? 120 : undefined}
            aria-label="Playlist name"
            placeholder="Give it a name"
            value={newPlaylistName}
            readOnly={savingPlaylist}
            onChange={(e) => setNewPlaylistName(e.target.value)}
          />
          <label className="group-toggle">
            <input
              type="checkbox"
              checked={playlistDraft.collaborative}
              disabled={savingPlaylist}
              onChange={(e) => setPlaylistDraft({ ...playlistDraft, collaborative: e.target.checked })}
            />
            Collaborative playlist
          </label>
          {playlistDraft.collaborative && (
            <p className="sub">
              {playlistDraft.songs.length > 200
                ? 'Choose up to 200 songs for a collaborative playlist.'
                : 'Start with invites closed. You can enable the link after saving. Members can add and remove songs.'}
            </p>
          )}
          <div className="acts">
            <button type="button" className="btn" disabled={savingPlaylist} onClick={() => setPlaylistDraft(null)}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn pri"
              disabled={
                savingPlaylist ||
                !newPlaylistName.trim() ||
                (playlistDraft.collaborative && (playlistDraft.songs.length > 200 || newPlaylistName.length > 120))
              }
            >
              {savingPlaylist ? 'Saving…' : 'Create playlist'}
            </button>
          </div>
        </Modal>
      )}
      {deleteTarget && (
        <Modal titleId="delete-title" onClose={() => !savingPlaylist && setDeleteTarget(null)}>
          <h2 id="delete-title">Delete playlist?</h2>
          <p className="sub">
            “{deleteTarget.name}” will be removed {isGroup(deleteTarget) ? 'for all members' : 'from your library'}
            . This can’t be undone.
          </p>
          {deleteTarget.shareId && (
            <p className="sub">
              The shared link will still work. To disable it first, cancel and choose Share, then Stop sharing.
            </p>
          )}
          <div className="acts">
            <button className="btn" data-autofocus disabled={savingPlaylist} onClick={() => setDeleteTarget(null)}>
              Cancel
            </button>
            <button className="btn danger" disabled={savingPlaylist} onClick={() => deletePlaylist(deleteTarget)}>
              Delete playlist
            </button>
          </div>
        </Modal>
      )}
      {songsToAdd && (
        <Modal titleId="modal-add-h" onClose={() => setSongsToAdd(null)}>
          <h2 id="modal-add-h">
            Add to playlist{songsToAdd.length > 1 ? ' · ' + songsToAdd.length + ' songs' : ''}
          </h2>
          {userPlaylists.length ? (
            <div className="pick">
              {userPlaylists.map((pl) => (
                <button
                  key={pl.id}
                  disabled={
                    savingPlaylist || songsToAdd.every((item) => pl.songs?.some((song) => sameTrack(song, item)))
                  }
                  onClick={() => addToPlaylist(pl.id)}
                >
                  <span className="pick-ic">
                    <Ic.library s={18} />
                  </span>
                  {pl.name}
                  {isGroup(pl) && <small>Collaborative</small>}
                  {songsToAdd.every((item) => pl.songs?.some((song) => sameTrack(song, item))) && (
                    <small>Already added</small>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <p className="empty">You don’t have any playlists yet.</p>
          )}
          <div className="acts">
            <button className="btn" onClick={() => setSongsToAdd(null)}>
              Cancel
            </button>
            <button
              className="btn pri"
              disabled={savingPlaylist}
              onClick={() => {
                setSongsToAdd(null);
                openNewPlaylist(songsToAdd);
              }}
            >
              <Ic.plus s={18} />
              New playlist
            </button>
          </div>
        </Modal>
      )}
      {shareModal && (
        <Modal titleId="modal-share-h" onClose={() => setShareModal(null)}>
          <h2 id="modal-share-h">Share “{shareModal.name}”</h2>
          <p className="sub">
            Anyone signed in to Void who opens this link can listen and save a copy. Sharing again refreshes it
            with your latest songs.
          </p>
          <div className="copy-row">
            <input
              readOnly
              aria-label="Share link"
              value={shareModal.url}
              data-autofocus
              onFocus={(e) => e.target.select()}
            />
            <button className="btn pri" onClick={() => copyLink(shareModal.url)}>
              Copy link
            </button>
          </div>
          <div className="acts">
            <button className="btn danger" onClick={() => stopSharing(shareModal)}>
              Stop sharing
            </button>
            {navigator.share && (
              <button
                className="btn"
                onClick={() => navigator.share({ title: shareModal.name, url: shareModal.url }).catch(() => {})}
              >
                Share…
              </button>
            )}
            <button className="btn" onClick={() => setShareModal(null)}>
              Done
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
