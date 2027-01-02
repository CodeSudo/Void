import { StatsCard } from '../social/MusicCard';
import { Friends } from '../social/Friends';
import type { Social } from '../social/useSocial';
import { MadeForYou } from './MadeForYou';
import type { HomeFeed } from '../catalog/useHomeFeed';
import { HistoryPage } from './HistoryPage';
import { LibraryNavigation } from './LibraryNavigation';
import { RETENTION_MS } from './recovery';
import { DeviceFiles, type DeviceAudio } from '../offline/DeviceAudio';
import type { Personal } from './usePersonal';
import { SmartPlaylists, SavedItems } from './SavedItems';
import { Ic } from '../ui/icons';
import { decode, getName, getImg } from '../domain/display';
import { topOf, fmtDuration } from '../domain/userdata';
import LibraryItems from './LibraryItems';
import { Recap } from './Personal';
import type { Player } from '../player/usePlayer';
import type { Account } from '../account/useAccountLibrary';
import type { AppProps } from '../app/types';
import type { CollectionActions } from './useCollectionActions';
import type { Selection } from '../catalog/useSelection';
import type { TrackRow } from './TrackRow';

const fmtDate = (ms: number) =>
  new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

interface Props {
  audio: DeviceAudio;
  feed: HomeFeed;
  social: Social;
  personal: Personal;
  user: AppProps['user'];
  account: Account;
  collection: CollectionActions;
  player: Player;
  selection: Selection;
  row: TrackRow;
}
export function LibraryPage({
  social,
  feed,
  audio,
  personal,
  user,
  account,
  collection,
  player,
  selection,
  row,
}: Props) {
  const { stats, likedSongs, followed } = account;
  const { rooms, userPlaylists, libTab, setLibTab, libraryQuery, setLibraryQuery, setImporting, openNewPlaylist } =
    collection;
  const { playSong, playShuffled } = player;
  const { handleCardClick, openArtist } = selection;

  return (
    <>
      <div className="intro-line library-heading">
        <h1 className="h1">Your library</h1>
        <button className="btn" aria-label="Import from Spotify" onClick={() => setImporting(true)}>
          <Ic.download s={17} />
          Import<span> from Spotify</span>
        </button>
      </div>
      <div className="library-layout">
        <LibraryNavigation
          current={libTab}
          select={(section) => {
            setLibTab(section);
            setLibraryQuery('');
            document.getElementById('main')?.scrollTo({ top: 0 });
          }}
        />
        <div className="library-content">
          {libTab === 'playlists' && rooms.problem && (
            <p className="hint warn" role="status">
              Collaborative playlists are unavailable. Your personal playlists are still here.
            </p>
          )}
          {libTab === 'friends' ? (
            <Friends social={social} account={account} selection={selection} player={player} />
          ) : libTab === 'made' ? (
            <MadeForYou
              account={account}
              uid={user.uid}
              selection={selection}
              feed={feed}
              player={player}
              personal={personal}
            />
          ) : libTab === 'recent' ? (
            <HistoryPage account={account} player={player} row={row} />
          ) : libTab === 'deleted' ? (
            <section className="deleted-lists">
              <h2>Recently deleted</h2>
              <p className="sub">
                Restore playlists for 30 days. Collaborative playlists return as private copies.
              </p>
              {!collection.canEdit ? (
                <p className="empty">Connect and finish syncing to recover playlists.</p>
              ) : !account.deleted.length ? (
                <p className="empty">No playlists to restore.</p>
              ) : (
                account.deleted.map((item) => {
                  const expires = item.deletedAt + RETENTION_MS;
                  return (
                    <div key={item.id}>
                      <span>
                        <b>{item.name}</b>
                        <small>
                          {item.fromGroup ? 'Private copy · ' : ''}Recover until{' '}
                          {new Date(expires).toLocaleString(undefined, {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </small>
                      </span>
                      <button
                        className="btn"
                        disabled={collection.savingPlaylist}
                        onClick={() => collection.restore(item)}
                        aria-label={'Restore ' + item.name}
                      >
                        <Ic.undo s={16} />
                        Restore
                      </button>
                    </div>
                  );
                })
              )}
            </section>
          ) : libTab === 'device' ? (
            <DeviceFiles device={audio} />
          ) : libTab === 'smart' ? (
            <SmartPlaylists
              personal={personal}
              account={account}
              playlists={userPlaylists}
              row={row}
              player={player}
            />
          ) : libTab === 'hidden' || libTab === 'pinned' ? (
            <SavedItems
              tab={libTab}
              personal={personal}
              playlists={userPlaylists}
              row={row}
              open={handleCardClick}
            />
          ) : libTab === 'recap' ? (
            <Recap uid={user.uid} account={account} open={selection.openLocal} play={playSong} image={getImg} />
          ) : libTab !== 'stats' ? (
            <LibraryItems
              key={libTab}
              personal={personal}
              tab={libTab}
              removeAlbum={collection.toggleAlbum}
              savingAlbum={collection.savingAlbum}
              online={account.device.online}
              items={
                {
                  albums: account.albums,
                  playlists: userPlaylists,
                  liked: likedSongs,
                  artists: followed,
                }[libTab]
              }
              query={libraryQuery}
              onQuery={setLibraryQuery}
              row={row}
              image={getImg}
              name={getName}
              open={handleCardClick}
              create={() => openNewPlaylist([])}
              play={playSong}
              shuffle={playShuffled}
            />
          ) : stats?.plays ? (
            <div className="stats">
              <StatsCard label="All time" stats={stats} />
              <dl className="stat-tiles">
                <div>
                  <dt>Time listened</dt>
                  <dd>{fmtDuration(stats.seconds)}</dd>
                </div>
                <div>
                  <dt>Songs played</dt>
                  <dd>{stats.plays}</dd>
                </div>
                <div>
                  <dt>Counting since</dt>
                  <dd>{fmtDate(stats.since)}</dd>
                </div>
              </dl>
              <section className="shelf">
                <h2>Top artists</h2>
                <ol className="rank">
                  {topOf(stats.artists).map((a, i, all) => (
                    <li key={a.key}>
                      <button onClick={() => openArtist({ id: a.id ?? '', name: a.name })}>
                        <span className="rk">{i + 1}</span>
                        <span className="rname">{decode(a.name)}</span>
                        <span className="bar" style={{ '--w': `${(a.n / all[0].n) * 100}%` }} aria-hidden="true" />
                        <span className="rn">
                          {a.n} {a.n === 1 ? 'play' : 'plays'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
              <section className="shelf">
                <h2>Top songs</h2>
                <ol className="rank">
                  {topOf(stats.songs).map((s, i, all) => (
                    <li key={s.key}>
                      <div className="rowish">
                        <span className="rk">{i + 1}</span>
                        <img src={getImg(s.image)} alt="" loading="lazy" />
                        <span className="rname">
                          <b>{decode(s.name)}</b>
                          <small>{decode(s.artist || '')}</small>
                        </span>
                        <span className="bar" style={{ '--w': `${(s.n / all[0].n) * 100}%` }} aria-hidden="true" />
                        <span className="rn">
                          {s.n} {s.n === 1 ? 'play' : 'plays'}
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
              <p className="hint">
                A song counts once you’ve heard 30 seconds of it. Your stats are stored in your account only.
              </p>
            </div>
          ) : (
            <p className="empty">
              Play some music and your listening stats will appear here. A song counts once you’ve heard 30 seconds
              of it.
            </p>
          )}
        </div>
      </div>
    </>
  );
}
