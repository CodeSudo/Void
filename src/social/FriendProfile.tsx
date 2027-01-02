import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../platform/database';
import { Ic } from '../ui/icons';
import { decode } from '../domain/display';
import { followRef, readActivity } from './storage';
import { compatibility, blendForTwo, type Profile, type Pick } from './taste';
import { useProfile } from './useSocial';
import { Avatar } from './ProfileEditor';

export type Open = (name: string, picks: Pick[], description: string, play?: boolean) => void;

function LiveSong({ viewer, uid, open }: { viewer: string; uid: string; open: Open }) {
  const [live, set] = useState<ReturnType<typeof readActivity>>(null);
  useEffect(() => {
    let timer: number | undefined, expire: number | undefined;
    let unsubscribe: (() => void) | undefined;
    let mutual = false;
    function listen() {
      if (!mutual) return;
      unsubscribe = onSnapshot(
        doc(db, 'activity', uid),
        { includeMetadataChanges: true },
        (snap) => {
          clearTimeout(expire);
          const value = snap.metadata.fromCache ? null : readActivity(snap.data(), Date.now());
          set(value);
          if (value) expire = window.setTimeout(() => set(null), Math.max(0, value.until - Date.now()));
        },
        () => {
          set(null);
          // A stale heartbeat is unreadable. Retry while both people still follow.
          if (mutual) timer = window.setTimeout(listen, 45000);
        },
      );
    }
    function reset() {
      mutual = false;
      unsubscribe?.();
      clearTimeout(timer);
      clearTimeout(expire);
    }
    const stop = onSnapshot(
      followRef(db, uid, viewer),
      { includeMetadataChanges: true },
      (snap) => {
        reset();
        set(null);
        mutual = snap.exists() && !snap.metadata.fromCache;
        if (mutual) listen();
      },
      () => {
        reset();
        set(null);
      },
    );
    return () => {
      reset();
      stop();
    };
  }, [uid, viewer]);
  if (!live) return null;
  const { song } = live;
  return (
    <button className="live-pick" onClick={() => open(song.name, [song], '', true)}>
      <Ic.play s={15} />
      <span>
        Listening now · {decode(song.name)} {song.artist && ' · ' + song.artist}
      </span>
    </button>
  );
}

export function ProfileView({
  own,
  profile,
  open,
  following,
  toggle,
  viewer,
}: {
  own: Profile | null;
  profile: Profile;
  open: Open;
  following: boolean;
  toggle(): void;
  viewer: string;
}) {
  const match = own && compatibility(own, profile);
  return (
    <article className="friend-detail">
      <div className="friend-line">
        <Avatar {...profile} />
        <div>
          <h3>@{profile.handle}</h3>
          {profile.bio && <p>{profile.bio}</p>}
        </div>
        <button className={'btn ' + (following ? '' : 'pri')} onClick={toggle}>
          {following ? 'Unfollow' : 'Follow'}
        </button>
      </div>
      {following && <LiveSong uid={profile.uid} viewer={viewer} open={open} />}
      {match && own ? (
        <div className="blend-card">
          <div className="blend-art" aria-hidden>
            <i />
            <i />
            <i />
            <i />
          </div>
          <div>
            <span className="blend-title">Void Blend</span>
            <strong>{match.score}% taste match</strong>
            <p>
              {match.tracks} shared {match.tracks === 1 ? 'song' : 'songs'} · {match.artists} shared{' '}
              {match.artists === 1 ? 'artist' : 'artists'}
            </p>
            <button
              className="btn"
              onClick={() =>
                open(
                  'Void Blend',
                  blendForTwo(own, profile),
                  '@' + own.handle + ' + @' + profile.handle + ' · Daily picks from both profiles.',
                )
              }
            >
              Open Blend <Ic.play s={15} />
            </button>
          </div>
        </div>
      ) : null}
      <p className="hint">
        {match
          ? 'Taste match compares songs, artists and languages on both profiles. Your Blend refreshes daily.'
          : 'Feature songs on both profiles to unlock Void Blend and taste matching.'}
      </p>
      <h3>Featured playlists</h3>
      {profile.lists.length ? (
        <div className="friend-shelves">
          {profile.lists.map((list, i) => (
            <button
              key={i}
              disabled={!list.songs.length}
              onClick={() => open(list.name, list.songs, 'Shared by @' + profile.handle)}
            >
              <span className="friend-sleeve">
                <Ic.disc s={32} />
              </span>
              <span>
                <b>{list.name}</b>
                <small>
                  {list.songs.length} {list.songs.length === 1 ? 'song' : 'songs'}
                </small>
              </span>
              <Ic.play s={17} />
            </button>
          ))}
        </div>
      ) : (
        <p className="hint">No playlists shared yet.</p>
      )}
    </article>
  );
}

export function Following({
  uid,
  viewer,
  show,
  open,
  remove,
}: {
  uid: string;
  viewer: string;
  show(s: string): void;
  open: Open;
  remove(): void;
}) {
  const result = useProfile(uid);
  if (!result) return <p className="hint">Loading profile…</p>;
  const person = result.profile;
  if (!person)
    return (
      <div className="friend-line">
        <span>Profile unavailable</span>
        <button className="link-btn" onClick={remove}>
          Unfollow
        </button>
      </div>
    );
  return (
    <article className="following-card">
      <button className="friend-line" onClick={() => show(person.handle)}>
        <Avatar {...person} />
        <span>
          <b>@{person.handle}</b>
          <small>{person.lists.length ? person.lists.map((l) => l.name).join(' · ') : 'View profile'}</small>
        </span>
        <Ic.back s={16} />
      </button>
      <LiveSong viewer={viewer} uid={uid} open={open} />
    </article>
  );
}
