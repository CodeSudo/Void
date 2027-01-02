import { RegionalCharts } from './RegionalCharts';
import { EditHome, MoodMix, Releases } from './HomeTools';
import type { Section } from './personalize';
import { distinctSections } from './homeSections';
import type { DeviceAudio } from '../offline/DeviceAudio';
import { Fragment, useMemo, useState, useEffect, useRef } from 'react';
import type { Personal } from '../library/usePersonal';
import { SongButton } from '../actions/SongButton';
import { type CatalogItem } from '../domain/music';
import type { Shelf } from './api';
import toast from 'react-hot-toast';
import { APIs, resolveSong } from './api';
import { Ic } from '../ui/icons';
import { decode, getName, getDesc, getImg, formatTime } from '../domain/display';
import { DailyMixes } from '../library/Personal';
import type { Player } from '../player/usePlayer';
import type { Account } from '../account/useAccountLibrary';
import type { HomeFeed } from './useHomeFeed';
import type { AppProps } from '../app/types';
import type { Selection } from './useSelection';
import type { TrackRow } from '../library/TrackRow';
import { badgeFor, createCards, skeleton } from './Cards';
import { JumpBackIn } from './JumpBackIn';
import { ShelfRail } from '../ui/ShelfRail';
import { SHELVES, LANGS } from './useHomeFeed';

const TYPE_LABEL: Record<string, string> = {
  song: 'Song',
  album: 'Album',
  playlist: 'Playlist',
  artist: 'Artist',
  radio_station: 'Radio',
  mix: 'Mix',
  channel: 'Channel',
  show: 'Podcast',
};

interface Props {
  audio: DeviceAudio;
  openLibrary(section: 'liked' | 'device' | 'playlists' | 'recent' | 'made'): void;
  personal: Personal;
  user: AppProps['user'];
  feed: HomeFeed;
  account: Account;
  player: Player;
  selection: Selection;
  row: TrackRow;
}
export function HomePage({ audio, openLibrary, personal, user, feed, account, player, selection, row }: Props) {
  const [editing, setEditing] = useState(false);
  const [explore, setExplore] = useState(false);
  const [limit, setLimit] = useState(3);
  const { online } = account.device;
  const { likedSongs, history, followed: subscriptions, userPlaylists: personalLists } = account;
  const {
    homeData: data,
    showLanguages,
    setShowLanguages,
    langs,
    toggleLang,
    launchBusy,
    launchErr,
    launch: live,
    loading,
    fetchHome,
  } = feed;
  const { visible, recommendable, artistAllowed, creditsAllowed } = personal;
  const followed = useMemo(() => subscriptions.filter(artistAllowed), [subscriptions, artistAllowed]);
  const { homeData, launch, liked, recents, tasteHistory, playlists } = useMemo(() => {
    const homeData = {
      ...data,
      trending: data.trending.filter(recommendable),
      topArtists: data.topArtists.filter(artistAllowed),
      newAlbums: data.newAlbums.filter(creditsAllowed),
      hindiPop: data.hindiPop.filter(creditsAllowed),
    };
    const launch = live
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => {
          if (item.type === 'song') return recommendable(item);
          if (item.type === 'artist') return artistAllowed(item);
          return item.type !== 'album' || creditsAllowed(item);
        }),
      }))
      .filter((s) => s.items.length);
    return {
      homeData,
      launch,
      liked: likedSongs.filter(recommendable),
      recents: history.filter(visible),
      tasteHistory: history.filter(recommendable),
      playlists: personalLists.map((list) => ({ ...list, songs: list.songs.filter(recommendable) })),
    };
  }, [data, live, likedSongs, history, personalLists, visible, recommendable, artistAllowed, creditsAllowed]);
  const { handleCardClick, openLocal } = selection;
  const { playSong, addToQueue, handoff } = player;
  const { shelf } = createCards(handleCardClick);
  const lookup = useRef<AbortController>();
  useEffect(() => () => lookup.current?.abort(), [player.currentSong, player.qIndex]);
  const openLaunchItem = async (it: CatalogItem) => {
    lookup.current?.abort();
    if (['album', 'playlist', 'artist'].includes(it.type || '')) return handleCardClick(it, it.type);
    const controller = new AbortController();
    lookup.current = controller;
    const timer = setTimeout(() => {
      if (!controller.signal.aborted) {
        controller.abort();
        toast.error('Loading took too long. Try again.');
      }
    }, 12000);
    const tid = toast.loading(`Loading ${getName(it)}…`);
    try {
      // Radio stations, mixes and shows have no feed endpoint in this API, so they play a search on their title
      const list =
        it.type === 'song'
          ? [await resolveSong(it, controller.signal)].filter((item) => item !== null)
          : await APIs.saavn.search(it.name, controller.signal);
      if (controller.signal.aborted) return;
      if (list.length) playSong(list, 0);
      else toast.error('Nothing playable found for this one');
    } catch {
      if (!controller.signal.aborted) toast.error('Couldn’t load this one');
    } finally {
      toast.dismiss(tid);
      clearTimeout(timer);
      if (lookup.current === controller) lookup.current = undefined;
    }
  };

  const hr = new Date().getHours();
  const greet = hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const launchHero =
    launch.find((x) => /trending/i.test(x.title))?.items.find((i) => i.type === 'song') || launch[0]?.items[0];
  const feat = launchHero || homeData.trending[0];
  const heroTrending =
    !launchHero || launch.some((x) => /trending/i.test(x.title) && x.items.includes(launchHero));

  const launchCard = (it: CatalogItem, i: number, badge: ReturnType<typeof badgeFor> | false) => (
    <article
      data-song={it.type === 'song' ? true : undefined}
      key={`${it.id}-${i}`}
      className={`card${it.type === 'artist' ? ' artist' : ''}`}
    >
      {it.type === 'song' && <SongButton song={it} resolve />}
      <button className="open-card" onClick={() => openLaunchItem(it)}>
        {badge && it.type !== 'song' && <span className={`sticker ${badge.cls}`}>{badge.text}</span>}
        <span className={`cover${it.type === 'artist' ? ' round' : ''}`}>
          <img src={getImg(it.image)} alt="" loading="lazy" />
        </span>
        <b>{getName(it)}</b>
        <small>{decode(it.subtitle || '') || TYPE_LABEL[it.type || ''] || ''}</small>
      </button>
    </article>
  );
  const launchShelf = (sec: Shelf) => (
    <section className="shelf" key={sec.id}>
      <h2>{decode(sec.title)}</h2>
      {sec.subtitle && <p className="sub shelf-sub">{decode(sec.subtitle)}</p>}
      <ShelfRail title={decode(sec.title)}>
        {sec.items.map((it, i) => launchCard(it, i, i === 0 && badgeFor(decode(sec.title))))}
      </ShelfRail>
    </section>
  );

  const featureVisible = explore || !recents.length || !personal.home.includes('recent');
  const sections = useMemo(
    () => distinctSections(launch, featureVisible ? feat : undefined),
    [launch, featureVisible, feat],
  );
  const fallback = featureVisible ? homeData.trending.slice(1) : homeData.trending;
  const show = explore ? limit : followed.length && personal.home.includes('releases') ? 1 : 2;
  const fallbackShelves = SHELVES.filter(([, key]) => homeData[key].length);
  const total = launch.length ? sections.length : fallbackShelves.length;
  function more() {
    setExplore(true);
    setLimit(explore ? limit + 3 : 3);
    if (!explore) document.getElementById('main')?.scrollTo({ top: 0 });
  }

  const featured = (
    <>
      {' '}
      {featureVisible && (
        <>
          {feat ? (
            <section className="feat" data-song>
              <div className="feature-copy">
                <span className="kicker">
                  <Ic.disc s={18} />
                  {heroTrending ? 'Trending now' : 'Featured'}
                </span>
                <h2>{getName(feat)}</h2>
                <p>{getDesc(feat)}</p>
              </div>
              <div className="sleeve" aria-hidden="true">
                <img src={getImg(feat.image)} alt="" />
              </div>
              <div className="acts">
                <button
                  className="btn pri"
                  onClick={() => (launchHero ? openLaunchItem(launchHero) : playSong(homeData.trending, 0))}
                >
                  <Ic.play s={18} />
                  {launchHero && ['album', 'playlist', 'artist'].includes(launchHero.type || '')
                    ? 'Open ' + launchHero.type
                    : 'Play now'}
                </button>
                {(!launchHero || feat.type === 'song') && <SongButton song={feat} resolve={!!launchHero} />}
                {!launchHero && (
                  <button className="btn" onClick={() => addToQueue(feat)}>
                    <Ic.queue s={18} />
                    Add to queue
                  </button>
                )}
              </div>
            </section>
          ) : (
            loading && <div className="feat sk" style={{ height: 260 }} />
          )}
        </>
      )}
    </>
  );
  const feedRows = (
    <>
      {' '}
      {launchBusy && !launch.length && !launchErr && (
        <p className="status sub" role="status">
          <span className="spin" aria-hidden="true" />
          Loading music…
        </p>
      )}
      {launchErr && !launch.length && (
        <div className="notice" role="status">
          <p>
            <b>The live feed didn’t load.</b> You can still explore the picks below.
          </p>
          <button className="btn" onClick={() => fetchHome()}>
            Try again
          </button>
        </div>
      )}
      {launch.length > 0 ? (
        sections.slice(0, show).map(launchShelf)
      ) : (
        <>
          {fallback.length > 0 && (
            <section className="shelf">
              <h2>Trending now</h2>
              <div className="rows">{fallback.slice(0, explore ? 10 : 4).map((s, i) => row(s, i, fallback))}</div>
            </section>
          )}

          {loading && !homeData.charts.length && (
            <section className="shelf">
              <h2>Top charts</h2>
              {skeleton()}
            </section>
          )}
          {fallbackShelves.slice(0, show).map(([t, k, ty]) => shelf(t, homeData[k], ty))}
          {!loading && !launchBusy && !homeData.trending.length && !fallbackShelves.length && (
            <p className="empty">We couldn’t load your picks. Try searching for a song or artist.</p>
          )}
        </>
      )}
      {total > show && !launchBusy && (
        <div className="home-more">
          <button className="btn" onClick={more}>
            {explore ? 'Show more' : 'Explore more music'}
            <Ic.down s={16} />
          </button>
        </div>
      )}
    </>
  );
  const panels: Record<Section, React.ReactNode> = {
    shortcuts: (
      <div className="home-links" role="group" aria-label="Library shortcuts">
        <button onClick={() => openLibrary('liked')}>
          <Ic.heart s={18} />
          Liked songs
        </button>
        <button onClick={() => openLibrary('playlists')}>
          <Ic.library s={18} />
          Playlists
        </button>
        <button onClick={() => openLibrary('device')}>
          <Ic.download s={18} />
          On this device{audio.files.length > 0 ? ' · ' + audio.files.length : ''}
        </button>
      </div>
    ),
    recent: recents.length > 0 && <JumpBackIn songs={recents} play={playSong} all={() => openLibrary('recent')} />,
    daily:
      liked.length || tasteHistory.length || playlists.some((p) => p.songs.length) || homeData.trending.length ? (
        <DailyMixes
          more={() => openLibrary('made')}
          events={account.listening.events}
          allowed={recommendable}
          taste={personal.taste}
          uid={user.uid}
          liked={liked}
          history={tasteHistory}
          playlists={playlists}
          trending={homeData.trending}
          followed={followed}
          play={playSong}
          image={getImg}
          open={openLocal}
        />
      ) : null,
    releases: followed.length > 0 && (
      <Releases followed={followed} visible={recommendable} player={player} selection={selection} />
    ),
    moods: (
      <MoodMix
        uid={user.uid}
        langs={langs}
        taste={{ liked, history: tasteHistory, playlists, followed, level: personal.taste }}
        player={player}
        selection={selection}
        visible={recommendable}
      />
    ),
    discovery: (
      <>
        {featured}
        {feedRows}
      </>
    ),
  };
  return (
    <div className="home-page">
      <div className="intro-line">
        <div className="home-heading">
          <div className="home-title">
            <h1 className="h1">{greet}</h1>
            {online && !explore && (
              <button className="home-customize" aria-expanded={editing} onClick={() => setEditing(!editing)}>
                <Ic.tune s={16} />
                Customize Home
              </button>
            )}
          </div>
          {online && (
            <div className="home-tabs" role="group" aria-label="Home sections">
              <button aria-pressed={!explore} onClick={() => setExplore(false)}>
                For you
              </button>
              <button
                aria-pressed={explore}
                onClick={() => {
                  setEditing(false);
                  setExplore(true);
                  setLimit(3);
                }}
              >
                Explore
              </button>
            </div>
          )}
        </div>
        {online && (
          <button
            className="chip language-toggle"
            aria-expanded={showLanguages}
            aria-label={`Music languages, ${langs.join(', ')}`}
            onClick={() => setShowLanguages((open) => !open)}
          >
            {langs.length > 2
              ? `${langs.length} languages`
              : langs.map((l) => l[0].toUpperCase() + l.slice(1)).join(' + ')}
            <Ic.down s={16} />
          </button>
        )}
      </div>
      {online && handoff.enabled && handoff.remote && (
        <section className="continue-panel">
          <img src={getImg(handoff.remote.song.image)} alt="" />
          <span className="meta">
            <small>
              {handoff.remote.device} · {formatTime(handoff.remote.position)} · {handoff.remote.queue.length}{' '}
              queued
            </small>
            <b>{getName(handoff.remote.song)}</b>
          </span>
          <button className="btn pri" onClick={handoff.take}>
            <Ic.play s={16} />
            Continue here
          </button>
        </section>
      )}
      {online && showLanguages && (
        <div className="chips langs" role="group" aria-label="Music languages">
          {LANGS.map((l) => (
            <button
              key={l}
              aria-pressed={langs.includes(l)}
              className={`chip${langs.includes(l) ? ' on' : ''}`}
              onClick={() => toggleLang(l)}
            >
              {l[0].toUpperCase() + l.slice(1)}
            </button>
          ))}
        </div>
      )}

      {editing && online && !explore && <EditHome personal={personal} done={() => setEditing(false)} />}
      {!online && panels.shortcuts}
      {!online ? (
        <section className="shelf">
          <h2>Available offline</h2>
          {audio.files.length ? (
            <div className="quick">
              {audio.files.slice(0, 4).map((file) => (
                <button key={file.id} className="tile" onClick={() => audio.play(file)}>
                  <span className="pbtn">
                    <Ic.play s={15} />
                  </span>
                  <span className="t">
                    <b>{file.name}</b>
                    <small>On this device</small>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="file-import">
              <div>Play audio files you own or have permission to save.</div>
              <button className="btn pri" onClick={() => openLibrary('device')}>
                Choose files
              </button>
            </div>
          )}
          <p className="hint">
            {account.device.savedAt
              ? 'Your saved library is available to browse. Streaming needs a connection.'
              : 'Connect to refresh your library.'}
          </p>
        </section>
      ) : explore ? (
        <>
          {featured}
          <RegionalCharts feed={feed} selection={selection} />
          {panels.moods}
          {feedRows}
        </>
      ) : (
        <>
          {personal.home.map((id) => (
            <Fragment key={id}>{panels[id]}</Fragment>
          ))}
          {!personal.home.some((id) => Boolean(panels[id])) && (
            <p className="empty">No picks yet. Choose more sections in Customize Home or open Explore.</p>
          )}
        </>
      )}
    </div>
  );
}
