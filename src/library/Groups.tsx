import { markCopies } from './noteKeys';
import { profileFields } from './playlistProfile';
import type { QueryDocumentSnapshot, FieldValue } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import Modal from '../ui/Modal';
import { trimSong } from '../domain/userdata';
import { trackList, isGroup, type Track, type Playlist, type Group } from '../domain/music';

export const groupFromHash = (hash: string) => /^#\/join\/([\w-]{8,64})$/.exec(hash)?.[1];
export const playlistRef = (uid: string, list: Playlist) =>
  isGroup(list) ? doc(db, 'groups', list.groupId) : doc(db, 'users', uid, 'playlists', list.id);

const positiveSeconds = (value: string | number) => (Number.isFinite(+value) && +value > 0 ? +value : 0);
const secureUrl = (value: unknown) => typeof value === 'string' && value.startsWith('https://');
function cleanSong(input: Track): Track {
  const song = trimSong(input);
  const name = typeof song.primaryArtists === 'string' ? song.primaryArtists : '';
  return {
    ...song,
    ...(Number.isSafeInteger(input.copyId) ? { copyId: input.copyId } : {}),
    primaryArtists: name,
    duration: positiveSeconds(song.duration),
    image: Array.isArray(song.image)
      ? song.image.filter((i) => secureUrl(i?.url))
      : secureUrl(song.image)
        ? song.image
        : '',
    downloadUrl: song.downloadUrl.filter((i) => secureUrl(i?.url)),
  };
}

function fromDocument(snapshot: QueryDocumentSnapshot): Group {
  const data = snapshot.data();
  const songs = trackList(data.songs).map(cleanSong);
  return {
    name: String(data.name),
    ...profileFields(data),
    ownerUid: String(data.ownerUid),
    members: Array.isArray(data.members) ? data.members.filter((m) => typeof m === 'string') : [],
    joinOpen: data.joinOpen === true,
    id: 'group-' + snapshot.id,
    groupId: snapshot.id,
    songs,
  };
}

export function useGroups(uid: string) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [problem, setProblem] = useState(false);
  const [invite, setInvite] = useState<Group | null>(null);
  const [manageId, setManageId] = useState<string | null>(null);
  useEffect(() => {
    const lists = query(collection(db, 'groups'), where('members', 'array-contains', uid));
    return onSnapshot(
      lists,
      (snapshot) => {
        setGroups(snapshot.docs.map(fromDocument));
        setProblem(false);
      },
      () => setProblem(true),
    );
  }, [uid]);

  useEffect(() => {
    let active = true;
    async function inspect() {
      const id = groupFromHash(window.location.hash);
      if (!id) {
        setInvite(null);
        return;
      }
      try {
        const snapshot = await getDoc(doc(db, 'groups', id));
        if (!active || id !== groupFromHash(window.location.hash)) return;
        if (!snapshot.exists()) throw new Error();
        setInvite(fromDocument(snapshot));
      } catch {
        if (active && id === groupFromHash(window.location.hash)) {
          setInvite(null);
          toast.error('This invitation is closed or unavailable.');
        }
      }
    }
    inspect();
    window.addEventListener('hashchange', inspect);
    return () => {
      active = false;
      window.removeEventListener('hashchange', inspect);
    };
  }, [uid]);

  async function create(name: string, songs: Track[]) {
    if (songs.length > 200) throw new Error('Too many songs');
    const created = await addDoc(collection(db, 'groups'), {
      name: name.slice(0, 120),
      songs: markCopies(songs.map(trimSong)),
      ownerUid: uid,
      members: [uid],
      joinOpen: false,
    });
    setManageId(created.id);
  }

  function closeInvite() {
    setInvite(null);
    if (groupFromHash(window.location.hash)) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  return {
    groups,
    problem,
    create,
    invite,
    closeInvite,
    manage: setManageId,
    managed: groups.find((g) => g.groupId === manageId),
  };
}

export function GroupDialogs({
  rooms,
  uid,
  open,
  exit,
  copy,
}: {
  rooms: ReturnType<typeof useGroups>;
  uid: string;
  open(group: Group): void;
  exit(): void;
  copy(url: string): void;
}) {
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const { invite, managed: group } = rooms;
  useEffect(() => setConfirm(false), [group?.groupId]);
  const close = () => {
    rooms.manage(null);
    setConfirm(false);
  };
  async function perform(job: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await job();
    } catch {
      toast.error('Couldn’t update this playlist. Check the invitation and try again.');
    } finally {
      setBusy(false);
    }
  }
  if (invite) {
    const member = invite.members.includes(uid);
    return (
      <Modal titleId="join-title" onClose={() => !busy && rooms.closeInvite()}>
        <h2 id="join-title">
          {member ? 'Open' : 'Join'} “{invite.name}”?
        </h2>
        <p className="sub">
          {invite.songs.length} songs · {invite.members.length} members
        </p>
        {!member && (
          <p>
            Everyone who joins can add and remove songs. Members and signed-in people with the open link can see
            your account ID.
          </p>
        )}
        <div className="acts">
          <button className="btn" disabled={busy} onClick={rooms.closeInvite}>
            Cancel
          </button>
          <button
            className="btn pri"
            disabled={busy || (!member && invite.members.length >= 30)}
            onClick={() =>
              perform(async () => {
                if (!member) await updateDoc(playlistRef(uid, invite), { members: arrayUnion(uid) });
                rooms.closeInvite();
                open(invite);
              })
            }
          >
            {member ? 'Open playlist' : invite.members.length >= 30 ? 'Playlist full' : 'Join playlist'}
          </button>
        </div>
      </Modal>
    );
  }
  if (!group) return null;
  const owner = group.ownerUid === uid;
  const url = window.location.origin + window.location.pathname + '#/join/' + group.groupId;
  const change = (data: { joinOpen?: boolean; members?: FieldValue | string[] }) =>
    updateDoc(playlistRef(uid, group), data);
  return (
    <Modal titleId="group-title" onClose={() => !busy && close()}>
      <h2 id="group-title">{group.name}</h2>
      <p className="sub">
        {group.members.length} of 30 members · {group.songs.length} of 200 songs
      </p>
      {owner ? (
        <>
          <p>
            Members can add and remove songs. Anyone signed in with the open link can view the playlist and member
            IDs, then join. Reopening invites reuses this link.
          </p>
          {group.joinOpen && (
            <div className="copy-row">
              <input readOnly value={url} aria-label="Invitation link" onFocus={(e) => e.target.select()} />
              <button className="btn pri" onClick={() => copy(url)}>
                Copy link
              </button>
            </div>
          )}
          <div className="acts">
            <button
              className="btn"
              disabled={busy}
              onClick={() => perform(() => change({ joinOpen: !group.joinOpen }))}
            >
              {group.joinOpen ? 'Close invitations' : 'Enable invite link'}
            </button>
            {group.members.length > 1 && (
              <button
                className="btn danger"
                disabled={busy}
                onClick={() =>
                  confirm
                    ? perform(async () => {
                        await change({ joinOpen: false, members: [uid] });
                        setConfirm(false);
                      })
                    : setConfirm(true)
                }
              >
                {confirm ? 'Confirm removal of all editors' : 'Remove all editors'}
              </button>
            )}
            <button className="btn pri" onClick={close}>
              Done
            </button>
          </div>
        </>
      ) : (
        <>
          <p>Changes are shared with all members. Leaving removes this playlist from your library.</p>
          <div className="acts">
            <button className="btn" onClick={close}>
              Cancel
            </button>
            <button
              className="btn danger"
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  await change({ members: arrayRemove(uid) });
                  close();
                  exit();
                })
              }
            >
              Leave playlist
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
