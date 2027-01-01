import { isGroup, type Playlist } from '../domain/music';
import { SHARE_MAX } from '../domain/userdata';
import Modal from '../ui/Modal';
import { Ic } from '../ui/icons';
import type { CollectionActions } from './useCollectionActions';
import type { Sharing } from './useSharing';

interface Props {
  list: Playlist;
  uid: string;
  collection: CollectionActions;
  shares: Sharing;
  edit(): void;
  close(): void;
}
export function PlaylistOptions({ list: custom, uid, collection, shares, edit, close }: Props) {
  const { rooms, openNewPlaylist, setDeleteTarget } = collection;
  const { sharing, sharePlaylist } = shares;
  const owner = !isGroup(custom) || custom.ownerUid === uid;
  const editable = collection.canEdit && !collection.savingPlaylist;
  const detailsSongs = custom.songs;
  return (
    <Modal titleId="list-options-title" onClose={() => close()}>
      <h2 id="list-options-title">{custom.name}</h2>
      <div className="list-options">
        {owner && (
          <button
            disabled={!editable}
            onClick={() => {
              close();
              edit();
            }}
          >
            <Ic.disc s={18} />
            Edit playlist
          </button>
        )}
        {isGroup(custom) ? (
          <button
            onClick={() => {
              close();
              rooms.manage(custom.groupId);
            }}
          >
            <Ic.share s={18} />
            {owner ? 'Manage invites' : 'Members'} ({custom.members.length})
          </button>
        ) : (
          <>
            <button
              disabled={sharing || !detailsSongs.length}
              onClick={() => {
                close();
                void sharePlaylist(custom);
              }}
            >
              <Ic.share s={18} />
              {detailsSongs.length > SHARE_MAX ? 'Share first ' + SHARE_MAX : 'Share'}
            </button>
            <button
              onClick={() => {
                close();
                openNewPlaylist(detailsSongs, false, true, custom.name.slice(0, 104) + ' · Together');
              }}
            >
              <Ic.plus s={18} />
              Collaborative copy
            </button>
          </>
        )}
        {owner && (
          <button
            className="remove-list"
            disabled={!editable}
            onClick={() => {
              close();
              setDeleteTarget(custom);
            }}
          >
            <Ic.trash s={18} />
            Delete
          </button>
        )}
      </div>
      {!collection.canEdit && <p className="hint">Connect and finish syncing to edit this playlist.</p>}
      <div className="acts">
        <button className="btn" onClick={() => close()}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
