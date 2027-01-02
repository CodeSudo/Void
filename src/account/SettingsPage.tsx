import { TasteControl } from '../library/TasteControl';
import { useRef, useState } from 'react';
import { groups, settingMatches, topicIDs, type SettingGroup } from './settingsFilter';
import { decode, getName } from '../domain/display';
import { trackKey } from '../domain/tracks';
import { OfflineSettings } from '../offline/OfflineSettings';
import type { DeviceAudio } from '../offline/DeviceAudio';
import type { Personal } from '../library/usePersonal';
import { Ic } from '../ui/icons';
import Sound from '../player/Sound';
import { QUALITIES } from '../player/usePlayer';
import { Appearance } from '../ui/Appearance';
import type { Player } from '../player/usePlayer';
import type { Account } from './useAccountLibrary';
import type { AppProps } from '../app/types';
import type { CollectionActions } from '../library/useCollectionActions';
import { SPEEDS, SLEEP } from '../player/controls';

interface Props {
  privateMode: boolean;
  togglePrivate(): void;
  audio: DeviceAudio;
  personal: Personal;
  user: AppProps['user'];
  install: AppProps['install'];
  theme: AppProps['theme'];
  account: Account;
  collection: CollectionActions;
  player: Player;
  setConfirmOut: (open: boolean) => void;
}
export function SettingsPage({
  audio,
  user,
  install,
  theme,
  account,
  collection,
  player,
  setConfirmOut,
  privateMode,
  togglePrivate,
  personal,
}: Props) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<SettingGroup>('All');
  const input = useRef<HTMLInputElement>(null);
  const matches = settingMatches(group, query);
  const count = topicIDs.filter(matches).length;
  function reset() {
    setGroup('All');
    setQuery('');
    input.current?.focus();
  }
  const { likedSongs, history } = account;
  const { userPlaylists } = collection;
  const {
    quality,
    speed,
    sleepMin,
    sound,
    setSound,
    eqSupported,
    setEqOn,
    applySleep,
    applySpeed,
    handleQualityChange,
    handoff,
  } = player;

  return (
    <>
      <div className="set">
        <header className="me">
          <div className="avatar">{(user.email?.[0] ?? 'V').toUpperCase()}</div>
          <div>
            <h1 className="h1" style={{ margin: 0 }}>
              Settings
            </h1>
            <p className="sub">{user.email}</p>
          </div>
        </header>

        <div className="settings-finder">
          <div className="library-filter">
            <Ic.search s={18} />
            <input
              ref={input}
              aria-label="Find a setting"
              type="search"
              placeholder="Find a setting"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setGroup('All');
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  reset();
                }
              }}
            />
          </div>
          <div className="settings-groups" role="group" aria-label="Settings categories">
            {groups.map((name) => (
              <button
                key={name}
                aria-pressed={group === name}
                onClick={() => {
                  setGroup(name);
                  setQuery('');
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <p className={count ? 'sr' : 'hint'} role="status">
            {count ? (
              count + (count === 1 ? ' matching group' : ' matching groups')
            ) : (
              <>
                No matching settings.{' '}
                <button className="link-btn" onClick={reset}>
                  Show all
                </button>
              </>
            )}
          </p>
        </div>
        {matches('library') && (
          <section className="library-snapshot" aria-label="Your library">
            <div>
              <b>{likedSongs.length}</b>
              <span>Liked songs</span>
            </div>
            <div>
              <b>{userPlaylists.length}</b>
              <span>Playlists</span>
            </div>
            <div>
              <b>{history.length}</b>
              <span>Played recently</span>
            </div>
          </section>
        )}
        {matches('offline') && <OfflineSettings audio={audio} device={account.device} />}
        {matches('appearance') && <Appearance theme={theme} />}
        {matches('listening') && (
          <section>
            <h2>Listening</h2>
            <div className="set-row">
              <span>Private session</span>
              <button
                className={'switch' + (privateMode ? ' on' : '')}
                role="switch"
                aria-label="Private session"
                aria-checked={privateMode}
                onClick={togglePrivate}
              >
                <i />
              </button>
            </div>
            <p className="hint">
              Start with an empty queue. Void skips history, search history, stats and device sync. Explicit saves
              still count. End the session to restore your previous queue.
            </p>
            <div className="set-row">
              <span>Autoplay similar songs</span>
              <button
                className={'switch' + (personal.autoplay ? ' on' : '')}
                role="switch"
                aria-label="Autoplay similar songs"
                aria-checked={personal.autoplay}
                onClick={personal.toggleAuto}
              >
                <i />
              </button>
            </div>
            <p className="hint">Continue after the last track with picks from your library and trending songs.</p>
          </section>
        )}
        {matches('recommendations') && (
          <section>
            <h2>Recommendations</h2>
            <TasteControl personal={personal} />
            <p className="hint">
              Song and playlist exclusions and 30-day artist snoozes apply to this account on this device. Use a
              song’s menu or playlist options to change your picks.
            </p>
            <details className="taste-settings">
              <summary>
                Manage exclusions (
                {personal.hidden.length + personal.prefs.playlists.length + personal.prefs.artists.length})
              </summary>
              {personal.prefs.artists.map((artist) => (
                <div className="set-row" key={'artist:' + artist.id + ':' + artist.name}>
                  <span>
                    {decode(artist.name)}
                    <small>Snoozed until {new Date(artist.until).toLocaleDateString()}</small>
                  </span>
                  <button
                    className="link-btn"
                    aria-label={'Unsnooze ' + decode(artist.name)}
                    onClick={() => personal.toggleSnooze(artist)}
                  >
                    Unsnooze
                  </button>
                </div>
              ))}
              {personal.prefs.playlists.map((entry) => (
                <div className="set-row" key={entry.key}>
                  <span>
                    {entry.name}
                    <small>Playlist</small>
                  </span>
                  <button
                    className="link-btn"
                    aria-label={'Allow playlist ' + entry.name}
                    onClick={() => personal.toggleExcluded(entry)}
                  >
                    Allow
                  </button>
                </div>
              ))}
              {personal.hidden.map((song) => (
                <div className="set-row" key={trackKey(song)}>
                  <span>
                    {getName(song)}
                    <small>Song</small>
                  </span>
                  <button
                    className="link-btn"
                    aria-label={'Allow song ' + getName(song)}
                    onClick={() => personal.toggleHidden(song)}
                  >
                    Allow
                  </button>
                </div>
              ))}
            </details>
          </section>
        )}
        {matches('devices') && (
          <section>
            <h2>Devices</h2>
            <div className="set-row">
              <span>Sync playback and queue</span>
              <button
                className={'switch' + (handoff.enabled ? ' on' : '')}
                role="switch"
                aria-checked={handoff.enabled}
                aria-label="Sync playback and queue"
                disabled={privateMode}
                onClick={handoff.toggle}
              >
                <i />
              </button>
            </div>
            <p className="hint">
              When enabled, your account saves the current track, position and up to 60 queued songs. Use Continue
              here on Home to switch devices.
            </p>
            {handoff.enabled && handoff.error && (
              <p className="hint warn" role="status">
                Sync is unavailable. Your queue still works here.{' '}
                <button className="link-btn" onClick={handoff.retry}>
                  Retry
                </button>
              </p>
            )}
          </section>
        )}
        {matches('playback') && (
          <section>
            <h2>Playback</h2>
            <div className="set-row">
              <span>Audio quality</span>
              <div className="chips">
                {QUALITIES.map(([k, l]) => (
                  <button
                    key={k}
                    aria-pressed={quality === k}
                    className={`chip${quality === k ? ' on' : ''}`}
                    onClick={() => handleQualityChange(k)}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div className="set-row">
              <span>Speed</span>
              <div className="chips">
                {SPEEDS.map((s) => (
                  <button
                    key={s}
                    aria-pressed={speed === s}
                    className={`chip${speed === s ? ' on' : ''}`}
                    onClick={() => applySpeed(s)}
                  >
                    {s}×
                  </button>
                ))}
              </div>
            </div>
            <div className="set-row">
              <span>Sleep timer</span>
              <div className="chips">
                {SLEEP.map((m) => (
                  <button
                    key={m}
                    aria-pressed={sleepMin === m}
                    className={`chip${sleepMin === m ? ' on' : ''}`}
                    onClick={() => applySleep(m)}
                  >
                    {m ? `${m} min` : 'Off'}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}
        {matches('sound') && (
          <Sound
            gapless={sound.gapless}
            onGapless={(gapless) => setSound((x) => ({ ...x, gapless }))}
            crossfade={sound.crossfade}
            onCrossfade={(secs) => setSound((x) => ({ ...x, crossfade: secs }))}
            eq={sound.eq}
            eqSupported={eqSupported}
            onEqToggle={setEqOn}
            onEqGain={(i, v) =>
              setSound((x) => ({ ...x, eq: { ...x.eq, gains: x.eq.gains.map((g, k) => (k === i ? v : g)) } }))
            }
            onEqPreset={(g) => setSound((x) => ({ ...x, eq: { ...x.eq, gains: [...g] } }))}
          />
        )}
        {matches('app') && (
          <section>
            <h2>App</h2>
            <div className="set-row">
              <span>
                {install.installed
                  ? 'Void is installed on this device'
                  : 'Install Void for quick access and an app-like window'}
              </span>
              {install.canInstall && (
                <button className="btn" onClick={install.install}>
                  <Ic.download s={18} />
                  Install
                </button>
              )}
            </div>
            {install.ios && (
              <p className="hint">On iPhone or iPad, tap the Share button in Safari, then “Add to Home Screen”.</p>
            )}
            {!install.canInstall && !install.installed && !install.ios && (
              <p className="hint">
                If your browser can install apps, you’ll find an Install option in its address bar or menu.
              </p>
            )}
            <p className="hint">
              Open Void online first and check Offline startup above. Sign-in, streaming and search need an
              internet connection.
            </p>
          </section>
        )}
        {matches('keyboard') && (
          <section>
            <h2>Keyboard shortcuts</h2>
            <div className="set-row">
              <span>Quick commands</span>
              <kbd>Ctrl / ⌘ + K</kbd>
            </div>
            <div className="set-row">
              <span>Volume</span>
              <kbd>↑ ↓</kbd>
            </div>
            <div className="set-row">
              <span>Queue / fullscreen lyrics</span>
              <kbd>Q / L</kbd>
            </div>
            <div className="set-row">
              <span>Shuffle / repeat</span>
              <kbd>S / R</kbd>
            </div>
            <div className="set-row">
              <span>Play or pause</span>
              <kbd>Space</kbd>
            </div>
            <div className="set-row">
              <span>Seek 10 seconds</span>
              <kbd>← →</kbd>
            </div>
            <div className="set-row">
              <span>Next or previous</span>
              <kbd>N / P</kbd>
            </div>
            <div className="set-row">
              <span>Mute</span>
              <kbd>M</kbd>
            </div>
            <div className="set-row">
              <span>Focus search</span>
              <kbd>/</kbd>
            </div>
          </section>
        )}
        {matches('gestures') && (
          <section>
            <h2>Touch controls</h2>
            <p className="sub">
              Swipe left or right on the player title or mini player artwork to skip or go back. Swipe up to open
              Now Playing.
            </p>
          </section>
        )}
        <button className="btn danger" onClick={() => setConfirmOut(true)}>
          <Ic.logout s={18} />
          Sign out
        </button>
      </div>
    </>
  );
}
