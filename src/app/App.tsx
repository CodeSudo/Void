import { LyricIndex, LyricsContext } from '../catalog/lyricIndex';
import { SearchBox } from '../catalog/SearchBox';
import { hintIndex } from '../catalog/suggestions';
import { CommandPalette } from './CommandPalette';
import { useMediaSession } from '../player/useMediaSession';
import { DeviceDock, useDeviceAudio } from '../offline/DeviceAudio';
import SpotifyImport from '../library/SpotifyImport';
import { useRoom, type Room } from '../player/useRoom';
import { RoomBanner, RoomDialog } from '../player/RoomControls';
import { SongContext, useSongActions } from '../actions/useSongActions';
import { useSongGestures } from '../actions/SongButton';
import { SongMenu } from '../actions/SongMenu';
import { SelectionBar } from '../actions/SelectionBar';
import { radioMix } from '../library/discovery';
import { usePersonal } from '../library/usePersonal';
import { useState, useRef, useEffect, useMemo } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import { Ic } from '../ui/icons';
import Modal from '../ui/Modal';
import useAccountLibrary from '../account/useAccountLibrary';
import { usePlayer } from '../player/usePlayer';
import { useSearch } from '../catalog/useSearch';
import { useShortcuts } from '../player/useShortcuts';
import { getName } from '../domain/display';
import { readSetting, writeSetting } from '../library/library';
import AdBreak from '../player/AdBreak';
import type { Tab, AppProps } from './types';
import { useCollectionActions } from '../library/useCollectionActions';
import { useSelection } from '../catalog/useSelection';
import { useSharing } from '../library/useSharing';
import { useHomeFeed } from '../catalog/useHomeFeed';
import { createTrackRow } from '../library/TrackRow';
import { HomePage } from '../catalog/HomePage';
import { useSocial, useProfileLinks } from '../social/useSocial';
import { PlaylistDialogs } from '../library/PlaylistDialogs';
import { NowPlaying, type PlayerPanel } from '../player/NowPlaying';

import { lazyScreen } from '../ui/lazyScreen';

const SearchPage = lazyScreen(() => import('../catalog/SearchPage').then((m) => m.SearchPage));
const DetailsPage = lazyScreen(() => import('../catalog/DetailsPage').then((m) => m.DetailsPage));
const LibraryPage = lazyScreen(() => import('../library/LibraryPage').then((m) => m.LibraryPage));
const SettingsPage = lazyScreen(() => import('../account/SettingsPage').then((m) => m.SettingsPage));
const ArtistPage = lazyScreen(() => import('../catalog/ArtistPage').then((m) => m.ArtistPage));
const MoodPage = lazyScreen(() => import('../catalog/MoodPage').then((m) => m.MoodPage));

const NAV = [
  ['home', 'Home', 'home'],
  ['search', 'Search', 'search'],
  ['library', 'Library', 'music'],
  ['profile', 'Settings', 'user'],
] as const;

const TOAST = {
  style: {
    background: 'var(--card)',
    color: 'var(--ink)',
    border: '2px solid var(--ink)',
    borderRadius: '14px',
    boxShadow: '3px 3px 0 var(--ink)',
    fontWeight: 700,
  },
};

export default function App(props: AppProps) {
  const [privateMode, setPrivateMode] = useState(false);
  const lyricIndex = useMemo(() => new LyricIndex(), [privateMode, props.user.uid]);
  return (
    <LyricsContext.Provider value={lyricIndex}>
      <Workspace
        key={String(privateMode)}
        {...props}
        privateMode={privateMode}
        togglePrivate={() => setPrivateMode(!privateMode)}
      />
    </LyricsContext.Provider>
  );
}

function Workspace({
  user,
  onSignOut,
  install,
  theme,
  privateMode,
  togglePrivate,
}: AppProps & { privateMode: boolean; togglePrivate(): void }) {
  const [tab, setTab] = useState<Tab>('home');

  const [theaterMode, setTheaterMode] = useState(false);

  const [pop, setPop] = useState(false);
  const [panel, setPanel] = useState<PlayerPanel>('queue');
  const [palette, setPalette] = useState<'all' | 'shortcuts' | null>(null);
  const dismissPlayer = () => {
    setTheaterMode(false);
    setPop(false);
  };

  const containerRef = useRef<HTMLElement>(null);
  const active = useRef(true);

  const account = useAccountLibrary(user);
  const { addToHistory, stats, setStats } = account;
  const feed = useHomeFeed(account.device.online);
  const collection = useCollectionActions(user, account, active, () => {
    selection.clear();
    setTab('library');
  });
  const personal = usePersonal(user.uid, collection.userPlaylists);
  const [room, setRoom] = useState<Room | null>(null);
  const following = room?.role === 'guest';
  const player = usePlayer({
    privateMode,
    following,
    detachGuest: () => {
      setRoom(null);
      toast('Left the listening room.');
    },
    autoplay: personal.autoplay,
    recommend: (seed, skip, context) =>
      radioMix(
        personal.recommendable(seed) ? seed : null,
        [...account.likedSongs, ...account.history, ...account.userPlaylists.flatMap((list) => list.songs)].filter(
          personal.recommendable,
        ),
        feed.homeData.trending.filter(personal.recommendable),
        skip,
        personal.taste,
        context,
      ),
    user,
    active,
    addToHistory: (song) => {
      if (!privateMode) addToHistory(song);
    },
    stats,
    setStats,
    onEmpty: dismissPlayer,
  });

  const deviceAudio = useDeviceAudio(user.uid, player);
  useMediaSession(player, deviceAudio);
  const roomControls = useRoom(user.uid, player, room, setRoom, privateMode);
  const { currentSong, isPlaying, ad, finishAd, prepareSignOut } = player;
  const selection = useSelection(user, account, collection.userPlaylists, player.playSong, setTab);
  const { selectedItem } = selection;
  const shares = useSharing(user, collection.userPlaylists, selection);
  const localHints = useMemo(
    () =>
      hintIndex({
        initial: true,
        albums: account.albums,
        people: account.followed,
        songs: [...account.history.slice(0, 250), ...account.likedSongs.slice(-250), ...feed.homeData.trending],
        lists: collection.userPlaylists.slice(0, 100),
      }),
    [
      account.albums,
      account.followed,
      account.history,
      account.likedSongs,
      feed.homeData.trending,
      collection.userPlaylists,
    ],
  );
  const search = useSearch(
    user.uid,
    () => {
      setTab('search');
      containerRef.current?.scrollTo({ top: 0 });
    },
    privateMode,
    localHints,
  );

  const { searchRef, changeSearch, doSearch } = search;
  const commands = useShortcuts(
    player,
    deviceAudio,
    () => {
      dismissPlayer();
      requestAnimationFrame(() => searchRef.current?.focus());
    },
    setPalette,
    (next) => {
      setPanel(next);
      setTheaterMode(true);
      setPop(true);
    },
  );
  const librarySection = (section: typeof collection.libTab) => {
    dismissPlayer();
    collection.setLibTab(section);
    collection.setLibraryQuery('');
    setTab('library');
  };

  const social = useSocial(user.uid, player, privateMode);
  useProfileLinks(social.search, () => librarySection('friends'));
  const lastMain = useRef<Tab>('home');

  useEffect(() => {
    if (['home', 'search', 'library', 'profile'].includes(tab)) lastMain.current = tab;
    containerRef.current?.scrollTo({ top: 0 });
  }, [tab, selectedItem?.id]);

  const [mini, setMini] = useState(() => readSetting('void_mini') === '1');

  useEffect(() => {
    writeSetting('void_mini', mini ? '1' : '0');
  }, [mini]);

  const { online } = account.device;

  // ───────── Auth, sign-out and player status ─────────
  const [confirmOut, setConfirmOut] = useState(false);
  const doSignOut = async () => {
    setConfirmOut(false);
    await prepareSignOut();
    await onSignOut();
  };

  const navTab = ['details', 'mood', 'artist'].includes(tab) ? lastMain.current : tab;

  const back = () => setTab(lastMain.current);
  const row = createTrackRow(player, collection);
  const actions = useSongActions();
  const gestures = useSongGestures();
  return (
    <SongContext.Provider value={actions}>
      <div className="shell" {...gestures}>
        <Toaster position="top-center" toastOptions={TOAST} />
        <a className="skip" href="#main">
          Skip to content
        </a>
        <p className="sr" aria-live="polite">
          {currentSong ? `${isPlaying ? 'Now playing' : 'Paused'}: ${getName(currentSong)}` : ''}
        </p>
        <div className="yt-host" aria-hidden="true">
          <div id="hidden-yt-player" />
        </div>
        {/* Rail (desktop) */}
        <nav className="rail" aria-label="Main">
          <div className="logo" aria-label="Void">
            v<span aria-hidden="true">o</span>id
          </div>
          {NAV.map(([k, label, ic]) => {
            const I = Ic[ic];
            return (
              <button
                key={k}
                className={navTab === k ? 'on' : ''}
                aria-current={navTab === k ? 'page' : undefined}
                onClick={() => setTab(k)}
              >
                <I />
                <span>{label}</span>
              </button>
            );
          })}
          <div className="grow" />
          <button onClick={() => setConfirmOut(true)}>
            <Ic.logout />
            <span>Sign out</span>
          </button>
        </nav>
        <main className="main" id="main" tabIndex={-1} ref={containerRef}>
          <header className="top">
            <div className="m-logo">void</div>
            <SearchBox
              search={search}
              online={online}
              privateMode={privateMode}
              commands={() => setPalette('all')}
            />
            <button
              className="mini-toggle"
              aria-pressed={mini}
              aria-label={mini ? 'Close mini player' : 'Open mini player'}
              onClick={() => setMini((m) => !m)}
            >
              <Ic.disc s={20} />
            </button>
            <button className="avatar-btn" aria-label="Settings and account" onClick={() => setTab('profile')}>
              {(user.email || '?')[0]}
            </button>
            {!online && (
              <p className="offline" role="status">
                <Ic.wifiOff s={16} />
                You’re offline.{' '}
                <button
                  className="link-btn"
                  onClick={() => {
                    collection.setLibTab('device');
                    setTab('library');
                  }}
                >
                  Play saved audio
                </button>
              </p>
            )}
          </header>

          {privateMode && (
            <div className="session-bar" role="status">
              Private session{' '}
              <button className="link-btn" onClick={togglePrivate}>
                End session
              </button>
            </div>
          )}
          {!currentSong && player.edits.length > 0 && (
            <div className="session-bar">
              Queue cleared{' '}
              <button className="link-btn" onClick={() => player.undoQueue()}>
                Undo
              </button>
            </div>
          )}
          {account.device.pending.length > 0 && (
            <div role="status" className="session-bar">
              {account.device.syncing
                ? 'Syncing library…'
                : account.device.pending.length + ' library edits waiting to sync'}
              <button className="link-btn" onClick={() => setTab('profile')}>
                Storage settings
              </button>
            </div>
          )}
          <RoomBanner controls={roomControls} />
          <SpotifyImport
            key={user.uid}
            uid={user.uid}
            visible={collection.importing}
            open={() => collection.setImporting(true)}
            close={() => collection.setImporting(false)}
            save={collection.saveImport}
          />
          <SelectionBar player={player} collection={collection} />
          <div className="page" key={`${tab}-${tab === 'details' ? selectedItem?.id : ''}`}>
            {tab === 'home' && (
              <HomePage
                openLibrary={(section) => {
                  collection.setLibTab(section);
                  collection.setLibraryQuery('');
                  setTab('library');
                }}
                audio={deviceAudio}
                personal={personal}
                user={user}
                feed={feed}
                account={account}
                player={player}
                selection={selection}
                row={row}
              />
            )}
            {tab === 'search' && (
              <SearchPage
                weekly={{ uid: user.uid, account, personal, feed, privateMode }}
                player={player}
                collection={collection}
                search={search}
                selection={selection}
                row={row}
              />
            )}
            {tab === 'mood' && <MoodPage selection={selection} back={back} />}
            {tab === 'details' && (
              <DetailsPage
                personal={personal}
                user={user}
                collection={collection}
                shares={shares}
                selection={selection}
                player={player}
                row={row}
                back={back}
              />
            )}
            {tab === 'library' && (
              <LibraryPage
                social={social}
                feed={feed}
                audio={deviceAudio}
                personal={personal}
                user={user}
                account={account}
                collection={collection}
                player={player}
                selection={selection}
                row={row}
              />
            )}
            {tab === 'artist' && (
              <ArtistPage personal={personal} selection={selection} player={player} row={row} back={back} />
            )}
            {tab === 'profile' && (
              <SettingsPage
                audio={deviceAudio}
                user={user}
                install={install}
                theme={theme}
                account={account}
                collection={collection}
                player={player}
                personal={personal}
                privateMode={privateMode}
                togglePrivate={togglePrivate}
                setConfirmOut={setConfirmOut}
              />
            )}
          </div>
        </main>
        <NowPlaying
          panel={panel}
          setPanel={setPanel}
          roomControls={privateMode ? undefined : roomControls}
          player={player}
          collection={collection}
          selection={selection}
          theaterMode={theaterMode}
          setTheaterMode={setTheaterMode}
          mini={mini}
          setMini={setMini}
          pop={pop}
          setPop={setPop}
        />{' '}
        <DeviceDock device={deviceAudio} />
        {/* Mobile nav */}
        <nav className="bnav" aria-label="Main">
          {NAV.map(([k, label, ic]) => {
            const I = Ic[ic];
            return (
              <button
                key={k}
                className={navTab === k ? 'on' : ''}
                aria-current={navTab === k ? 'page' : undefined}
                onClick={() => setTab(k)}
              >
                <I s={22} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
        {actions.target && (
          <SongMenu
            shared={roomControls.shared}
            uid={user.uid}
            target={actions.target}
            search={search}
            player={player}
            selection={selection}
            personal={personal}
            collection={collection}
            exitPlayer={() => {
              setTheaterMode(false);
              setPop(false);
            }}
          />
        )}
        <RoomDialog
          controls={roomControls}
          findSong={() => {
            dismissPlayer();
            setTab('search');
            changeSearch('');
            containerRef.current?.scrollTo({ top: 0 });
            requestAnimationFrame(() => searchRef.current?.focus());
          }}
        />
        <PlaylistDialogs user={user} collection={collection} shares={shares} selection={selection} />{' '}
        {palette && (
          <CommandPalette
            initial={palette}
            commands={[
              { label: 'Open playlists', run: () => librarySection('playlists') },
              { label: 'Liked songs', run: () => librarySection('liked') },
              { label: 'Made for you', run: () => librarySection('made') },
              { label: 'Friends and public profile', run: () => librarySection('friends') },
              { label: 'Listening history', run: () => librarySection('recent') },
              { label: 'Recently deleted playlists', run: () => librarySection('deleted') },
              { label: 'On this device', run: () => librarySection('device') },
              { label: 'New playlist', run: () => collection.openNewPlaylist([]) },
              {
                label: 'Settings',
                run: () => {
                  dismissPlayer();
                  setTab('profile');
                },
              },
              {
                label: 'Toggle mini player',
                run: () => {
                  dismissPlayer();
                  setMini((m) => !m);
                },
              },
              ...commands,
            ]}
            playlists={collection.userPlaylists}
            likes={account.likedSongs}
            history={account.history}
            queue={player.queue}
            audio={deviceAudio}
            online={online}
            play={(song) => {
              dismissPlayer();
              void player.playSong([song], 0);
            }}
            open={(list) => {
              dismissPlayer();
              void selection.handleCardClick(list, 'playlist_custom');
            }}
            search={(term) => {
              dismissPlayer();
              void doSearch(term);
            }}
            close={() => setPalette(null)}
          />
        )}
        {confirmOut && (
          <Modal titleId="modal-out-h" onClose={() => setConfirmOut(false)}>
            <h2 id="modal-out-h">Sign out of Void?</h2>
            <p className="sub">
              Your music will stop. Your likes, playlists and history stay saved to your account.
            </p>
            <div className="acts">
              <button className="btn" data-autofocus onClick={() => setConfirmOut(false)}>
                Stay signed in
              </button>
              <button className="btn danger" onClick={doSignOut}>
                <Ic.logout s={18} />
                Sign out
              </button>
            </div>
          </Modal>
        )}
        {ad && <AdBreak ad={ad} onDone={finishAd} />}
      </div>
    </SongContext.Provider>
  );
}
