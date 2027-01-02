import { useEffect, useRef, useState } from 'react';
import { collection, doc, getDocFromServer, onSnapshot } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { db } from '../platform/database';
import { Ic } from '../ui/icons';
import { ShareLink } from '../actions/ShareSong';
import { readSong } from '../catalog/readSong';
import { Following, ProfileView, type Open } from './FriendProfile';
import type { Account } from '../account/useAccountLibrary';
import type { Selection } from '../catalog/useSelection';
import type { Player } from '../player/usePlayer';
import { follow, disableActivity } from './storage';
import { handleOf, handlePattern, profileLink, resolvePicks } from './taste';
import { useProfile, type Social } from './useSocial';
import { Avatar, ProfileEditor } from './ProfileEditor';

type Props = { social: Social; account: Account; selection: Selection; player: Player };
export function Friends({ social, account, selection, player }: Props) {
  const { uid, settings, lookup, search } = social;
  const me = useProfile(uid);
  const [input, change] = useState(lookup);
  const [edit, editing] = useState(false);
  const [share, sharing] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const [offset, page] = useState(0);
  const [error, fail] = useState('');
  const [found, set] = useState<{ handle: string; uid: string }>();
  const [working, work] = useState('');
  const request = useRef<AbortController>();
  useEffect(
    () => () => {
      request.current?.abort();
      request.current = undefined;
    },
    [],
  );
  useEffect(() => {
    if (!social.online) return;
    return onSnapshot(
      collection(db, 'users', uid, 'following'),
      (snap) => {
        setIds(snap.docs.map((row) => row.id));
      },
      () => fail('Couldn’t load the accounts you follow.'),
    );
  }, [uid, social.online]);
  useEffect(() => {
    set(undefined);
    if (!lookup || !social.online) return;
    change(lookup);
    if (!handlePattern.test(lookup)) {
      set({ handle: lookup, uid: '' });
      return;
    }
    let active = true;
    void getDocFromServer(doc(db, 'handles', lookup))
      .then((snap) => {
        const id = snap.data()?.uid;
        if (active) set({ handle: lookup, uid: typeof id === 'string' && /^[\w-]{1,128}$/.test(id) ? id : '' });
      })
      .catch(() => {
        if (active) {
          fail('Couldn’t look up that username.');
          set({ handle: lookup, uid: '' });
        }
      });
    return () => {
      active = false;
    };
  }, [lookup, social.online]);
  const target = found?.handle === lookup ? found.uid : '';
  const result = useProfile(target === uid ? '' : target);
  const person = result?.profile;
  const toggle = async (id: string) => {
    try {
      await follow(db, uid, id, !ids.includes(id));
    } catch {
      toast.error('Couldn’t update your follows.');
    }
  };
  const open: Open = async (name, picks, description, play) => {
    if (request.current) return;
    const ctrl = new AbortController();
    request.current = ctrl;
    work(name);
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const known = [...account.history, ...account.likedSongs, ...account.userPlaylists.flatMap((p) => p.songs)];
      const songs = await resolvePicks(picks, known, readSong, ctrl.signal);
      if (request.current !== ctrl) return;
      if (!songs.length) return toast.error('These songs are unavailable. Try again later.');
      if (songs.length < picks.length)
        toast('Skipped ' + (picks.length - songs.length) + ' unavailable recordings.');
      if (play) void player.playSong(songs, 0, { order: 'sequential' });
      else
        selection.openLocal({
          name,
          id: 'friends-' + crypto.randomUUID(),
          description,
          songs,
          image: songs[0]?.image,
          mix: true,
        });
    } catch {
      if (request.current === ctrl) toast.error('Couldn’t open these songs.');
    } finally {
      clearTimeout(timer);
      if (request.current === ctrl) {
        request.current = undefined;
        work('');
      }
    }
  };
  if (!social.online) return <p className="empty">Connect to see friends and manage your profile.</p>;
  const profile = me?.profile;
  const ready = me && !me.error && (profile?.revision ?? '') === settings.revision;
  const start = Math.min(offset, Math.floor(Math.max(0, ids.length - 1) / 8) * 8);
  function show(handle: string) {
    search(handle);
    sharing(false);
    fail('');
    document.getElementById('main')?.scrollTo({ top: 0 });
  }
  return (
    <section className="friends">
      <h2>Friends</h2>
      <div className="my-profile">
        <div className="friend-line">
          <Avatar handle={profile?.handle ?? ''} avatar={profile?.avatar ?? ''} />
          <div>
            <h3>{profile ? '@' + profile.handle : 'Your profile'}</h3>
            <p>
              {profile
                ? settings.enabled
                  ? social.privateMode
                    ? 'Private session · Activity off'
                    : 'Activity shared with mutual follows'
                  : 'Activity off'
                : 'Private until you publish'}
            </p>
          </div>
          <button className="btn" disabled={!ready} onClick={() => editing(true)}>
            {profile ? 'Edit profile' : 'Create profile'}
          </button>
        </div>
        {profile && (
          <>
            {profile.bio && <p>{profile.bio}</p>}
            {!!profile.lists.length && <p>Featured · {profile.lists.map((list) => list.name).join(' · ')}</p>}
            {settings.enabled && (
              <button
                className="link-btn"
                onClick={() =>
                  void disableActivity(db, uid)
                    .then(() => toast.success('Activity sharing turned off'))
                    .catch(() => toast.error('Couldn’t turn off activity. Check your connection and try again.'))
                }
              >
                <Ic.eyeOff s={16} />
                Turn off activity
              </button>
            )}
            <button className="link-btn" onClick={() => sharing(!share)}>
              <Ic.share s={16} /> Share profile
            </button>
            {share && <ShareLink title={'@' + profile.handle + ' on Void'} url={profileLink(profile.handle)} />}
          </>
        )}
      </div>
      {(error || me?.error || social.problem) && (
        <p className="hint" role="alert">
          {error || 'Social features are unavailable. Check your connection and profile permissions.'}
        </p>
      )}
      <form
        className="friend-lookup"
        onSubmit={(e) => {
          e.preventDefault();
          show(handleOf(input));
        }}
      >
        <input
          aria-label="Find a friend"
          placeholder="Find a friend by @username"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={input}
          maxLength={25}
          onChange={(e) => change(e.target.value)}
        />
        <button type="submit" className="btn pri" aria-label="Search profiles">
          <Ic.search s={18} />
        </button>
      </form>
      {working && (
        <p className="hint" role="status">
          Finding recordings for {working}…{' '}
          <button
            className="link-btn"
            onClick={() => {
              request.current?.abort();
              request.current = undefined;
              work('');
            }}
          >
            Cancel
          </button>
        </p>
      )}
      {lookup ? (
        <>
          <button
            className="back"
            onClick={() => {
              show('');
              change('');
            }}
          >
            <Ic.back s={15} />
            Following
          </button>
          {target === uid ? (
            <p className="hint">This is your profile.</p>
          ) : found?.handle !== lookup || (target && !result) ? (
            <p className="hint" role="status">
              Loading…
            </p>
          ) : person?.handle === lookup ? (
            <ProfileView
              own={profile ?? null}
              profile={person}
              viewer={uid}
              open={open}
              following={ids.includes(target)}
              toggle={() => void toggle(target)}
            />
          ) : (
            <p className="empty">No profile found. Enter the full username.</p>
          )}
        </>
      ) : (
        <>
          <h3>Following · {ids.length}</h3>
          {ids.length ? (
            <div className="following-grid">
              {ids.slice(start, start + 8).map((id) => (
                <Following key={id} uid={id} viewer={uid} open={open} show={show} remove={() => void toggle(id)} />
              ))}
            </div>
          ) : (
            <p className="hint">
              Find a friend above to see their featured playlists here. Friends who follow you back can also share
              what’s playing.
            </p>
          )}
          {ids.length > 8 && (
            <div className="acts">
              <button className="btn" disabled={!start} onClick={() => page(start - 8)}>
                Previous
              </button>
              <button className="btn" disabled={start + 8 >= ids.length} onClick={() => page(start + 8)}>
                Next
              </button>
            </div>
          )}
        </>
      )}
      {edit && (
        <ProfileEditor
          syncing={!account.device.loaded || account.device.queueEdits}
          profile={profile ?? null}
          lists={account.userPlaylists}
          social={social}
          close={() => editing(false)}
        />
      )}
    </section>
  );
}
