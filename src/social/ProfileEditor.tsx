import { useState } from 'react';
import toast from 'react-hot-toast';
import Modal from '../ui/Modal';
import { Ic } from '../ui/icons';
import { coverData } from '../library/playlistProfile';
import type { Playlist } from '../domain/music';
import { db } from '../platform/database';
import { publishProfile } from './storage';
import { handleOf, handlePattern, MAX_LISTS, MAX_PICKS, type Profile } from './taste';
import type { Social } from './useSocial';

export function Avatar({ avatar, handle }: { avatar: string; handle: string }) {
  return avatar ? (
    <img className="friend-avatar" alt="" src={avatar} />
  ) : (
    <span aria-hidden className="friend-avatar">
      {handle ? handle[0].toUpperCase() : <Ic.user s={28} />}
    </span>
  );
}
export function ProfileEditor({
  profile,
  lists,
  social,
  syncing,
  close,
}: {
  profile: Profile | null;
  lists: Playlist[];
  social: Social;
  syncing: boolean;
  close(): void;
}) {
  const [base] = useState(profile?.revision ?? '');
  const [name, change] = useState(profile?.handle ?? '');
  const [bio, describe] = useState(profile?.bio ?? '');
  const [avatar, picture] = useState(profile?.avatar ?? '');
  const [enabled, enable] = useState(social.settings.enabled);
  const [ids, select] = useState(social.settings.lists);
  const [busy, wait] = useState(false);
  const [removing, remove] = useState(false);
  const [problem, report] = useState('');
  const handle = handleOf(name);
  const save = async () => {
    if (busy) return;
    if (!removing && !handlePattern.test(handle)) return report('Use 3–24 letters, digits or underscores.');
    wait(true);
    report('');
    try {
      const chosen = lists.filter((l) => ids.includes(l.id));
      await publishProfile(
        db,
        social.uid,
        base,
        removing ? null : { handle, bio, avatar, enabled, lists: chosen },
      );
      toast.success(removing ? 'Profile unpublished' : 'Profile published');
      close();
    } catch (e) {
      report(
        e instanceof Error && !('code' in e)
          ? e.message
          : 'Couldn’t update your profile. Check your connection and try again.',
      );
    } finally {
      wait(false);
    }
  };
  return (
    <Modal titleId="edit-public" onClose={() => !busy && close()}>
      <div className="profile-edit">
        <h2 id="edit-public">
          {removing ? 'Unpublish profile?' : profile ? 'Edit profile' : 'Create public profile'}
        </h2>
        {removing ? (
          <p className="sub">
            Your public profile, shared playlist snapshots and activity will disappear. Your username will become
            available again. Your private library and follows stay saved.
          </p>
        ) : (
          <>
            <p className="hint">
              Anyone signed in to Void can open your profile with your username or link. Your email and listening
              history stay private.
            </p>
            <div className="edit-avatar">
              <Avatar avatar={avatar} handle={handle} />
              <label className="btn">
                <Ic.user s={17} />
                Choose avatar
                <input
                  type="file"
                  aria-label="Choose avatar"
                  accept="image/jpeg,image/webp,image/png"
                  disabled={busy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    wait(true);
                    report('');
                    try {
                      picture(await coverData(file));
                    } catch {
                      report('Choose a JPEG, PNG or WebP image under 8 MB.');
                    } finally {
                      wait(false);
                    }
                  }}
                />
              </label>
              {avatar && (
                <button className="link-btn" onClick={() => picture('')}>
                  Remove
                </button>
              )}
            </div>
            <label>
              Username
              <input
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                placeholder="your_name"
                maxLength={25}
                value={name}
                onChange={(e) => change(e.target.value)}
              />
            </label>
            <label>
              Bio
              <textarea
                maxLength={180}
                rows={2}
                value={bio}
                onChange={(e) => describe(e.target.value)}
                placeholder="What are you listening to?"
              />
            </label>
            <fieldset>
              <legend>Featured playlists</legend>
              <p className="hint">
                Choose up to {MAX_LISTS} personal playlists. Publishing shares each name and the first {MAX_PICKS}{' '}
                songs as a snapshot. Publish again to update them.
              </p>
              <div className="profile-lists">
                {lists.length ? (
                  lists.map((list) => (
                    <label key={list.id}>
                      <input
                        type="checkbox"
                        disabled={
                          busy ||
                          (!ids.includes(list.id) &&
                            ids.filter((id) => lists.some((l) => l.id === id)).length >= MAX_LISTS)
                        }
                        checked={ids.includes(list.id)}
                        onChange={(e) =>
                          select(e.target.checked ? [...ids, list.id] : ids.filter((id) => id !== list.id))
                        }
                      />
                      <span>{list.name}</span>
                      <small>{Math.min(list.songs.length, MAX_PICKS)}</small>
                    </label>
                  ))
                ) : (
                  <p className="hint">Create a personal playlist to feature it here.</p>
                )}
              </div>
            </fieldset>
            <label className="activity-opt">
              <input type="checkbox" checked={enabled} onChange={(e) => enable(e.target.checked)} />
              Share live listening with mutual follows
            </label>
            <p className="hint">
              Friends who follow you back can see the current song. Private sessions are excluded.
            </p>
            {profile && (
              <button
                className="link-btn"
                disabled={busy}
                onClick={() => {
                  remove(true);
                  report('');
                }}
              >
                Unpublish profile
              </button>
            )}
          </>
        )}
        {problem && (
          <p className="hint" role="alert">
            {problem}
          </p>
        )}
        <div className="acts">
          {syncing && !removing && <p className="hint">Wait for library sync to finish before publishing.</p>}
          <button className="btn" disabled={busy} onClick={() => (removing ? remove(false) : close())}>
            Cancel
          </button>
          <button
            className={'btn ' + (removing ? 'danger' : 'pri')}
            disabled={busy || !social.online || (syncing && !removing)}
            onClick={() => void save()}
          >
            {busy ? 'Working…' : removing ? 'Unpublish' : 'Publish profile'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
