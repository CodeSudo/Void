import { usePages } from '../ui/usePages';
import { createPortal } from 'react-dom';
import { useMemo, useState } from 'react';
import { providers, type Playlist } from '../domain/music';
import { getImg } from '../domain/display';
import { APIs } from '../catalog/api';
import type { Selection } from '../catalog/useSelection';
import { Ic } from '../ui/icons';
import Modal from '../ui/Modal';
import type { Account } from '../account/useAccountLibrary';
import type { Player } from '../player/usePlayer';
import { smartSongs, type SmartRule } from './discovery';
import type { Personal } from './usePersonal';
import type { TrackRow } from './TrackRow';

type Props = { personal: Personal; playlists: Playlist[]; row: TrackRow };
export function SavedItems({
  tab,
  personal,
  playlists,
  row,
  open,
}: Props & { tab: 'pinned' | 'hidden'; open: Selection['handleCardClick'] }) {
  const pins = tab === 'pinned';
  const items = pins ? personal.pinned : personal.hidden;
  const lists = pins ? playlists.filter((pl) => personal.pinnedLists.includes(pl.id)) : [];
  return (
    <>
      <p className="sub">
        {pins
          ? 'Pin songs or playlists to keep them here on this device.'
          : 'These songs stay out of recommendations on this device. Use the song menu to show them again.'}
      </p>
      {lists.length > 0 && (
        <div className="grid lib">
          {lists.map((pl) => (
            <div className="playlist-card" key={pl.id}>
              <button className="card" onClick={() => open(pl, 'playlist_custom')}>
                <span className="cover collage">
                  {pl.songs.slice(0, 4).map((song, i) => (
                    <img key={i} src={getImg(song.image)} alt="" />
                  ))}
                </span>
                <b>{pl.name}</b>
                <small>{pl.songs.length} songs</small>
              </button>
              <button
                className="pin-list"
                aria-label={'Unpin ' + pl.name}
                aria-pressed
                onClick={() => personal.toggleList(pl.id)}
              >
                <Ic.pin s={16} />
              </button>
            </div>
          ))}
        </div>
      )}
      {items.length > 0 ? (
        <div className="rows one">{items.map((s, i) => row(s, i, items))}</div>
      ) : (
        !lists.length && <p className="empty">{pins ? 'Nothing pinned yet.' : 'No hidden songs.'}</p>
      )}
    </>
  );
}

const empty: SmartRule = { from: 'all', name: '', provider: '', artist: '', language: '' };
const labels = { all: 'Entire library', liked: 'Liked songs', recent: 'Recent songs', playlists: 'Playlists' };
export function SmartPlaylists({
  personal,
  account,
  playlists,
  row,
  player,
}: Props & { account: Account; player: Player }) {
  const { rules, setRules } = personal;
  const [draft, setDraft] = useState<SmartRule | null>(null);
  const [index, setIndex] = useState(-1);
  const [selected, setSelected] = useState(0);
  const sources = useMemo(
    () => ({
      liked: account.likedSongs,
      recent: account.history,
      playlists: playlists.flatMap((pl) => pl.songs),
    }),
    [account.likedSongs, account.history, playlists],
  );
  const current = rules[selected];
  const songs = useMemo(() => (current ? smartSongs(current, sources) : []), [current, sources]);
  const page = usePages(songs.length, 'Smart playlist songs');
  const dismiss = () => setDraft(null);
  function edit(i: number) {
    setIndex(i);
    setDraft(rules[i] || empty);
  }
  return (
    <>
      <div className="intro-line">
        <p className="sub">Saved on this device. Matches update as your library changes.</p>
        <button className="btn pri" onClick={() => edit(-1)}>
          <Ic.plus s={18} />
          New smart playlist
        </button>
      </div>
      <div className="chips">
        {rules.map((rule, i) => (
          <button
            className={'chip' + (i === selected ? ' on' : '')}
            key={i}
            aria-pressed={selected === i}
            onClick={() => {
              setSelected(i);
              page.show(0);
            }}
          >
            {rule.name}
          </button>
        ))}
      </div>
      {current && (
        <section className="shelf">
          <h2>{current.name}</h2>
          <p className="sub">
            {[labels[current.from], current.artist, current.language, current.provider, songs.length + ' matches']
              .filter(Boolean)
              .join(' · ')}
          </p>
          <div className="acts">
            <button className="btn pri" disabled={!songs.length} onClick={() => player.playSong(songs, 0)}>
              <Ic.play s={16} />
              Play all
            </button>
            <button className="btn" onClick={() => edit(selected)}>
              Edit rules
            </button>
          </div>
          {songs.length ? (
            <>
              {page.controls}
              <div className="rows one">
                {songs.slice(page.start, page.end).map((s, i) => row(s, page.start + i, songs))}
              </div>
            </>
          ) : (
            <p className="empty">No matches yet. Try fewer filters.</p>
          )}
        </section>
      )}
      {draft &&
        createPortal(
          <Modal
            titleId="smart-title"
            as="form"
            onClose={dismiss}
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.name.trim()) return;
              const rule = {
                ...draft,
                name: draft.name.trim(),
                artist: draft.artist.trim(),
                language: draft.language.trim(),
              };
              setRules(index < 0 ? [...rules, rule] : rules.map((item, i) => (i === index ? rule : item)));
              setSelected(index < 0 ? rules.length : index);
              dismiss();
            }}
          >
            <h2 id="smart-title">{index < 0 ? 'New smart playlist' : 'Edit smart playlist'}</h2>
            <div className="song-form">
              <label>
                Name
                <input
                  required
                  data-autofocus
                  maxLength={64}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <label>
                Match songs from
                <select
                  value={draft.from}
                  onChange={(e) => setDraft({ ...draft, from: e.target.value as SmartRule['from'] })}
                >
                  {Object.entries(labels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Artist contains
                <input
                  maxLength={100}
                  value={draft.artist}
                  onChange={(e) => setDraft({ ...draft, artist: e.target.value })}
                />
              </label>
              <label>
                Language
                <input
                  maxLength={45}
                  placeholder="Any language"
                  value={draft.language}
                  onChange={(e) => setDraft({ ...draft, language: e.target.value })}
                />
              </label>
              <label>
                Music service
                <select value={draft.provider} onChange={(e) => setDraft({ ...draft, provider: e.target.value })}>
                  <option value="">All services</option>
                  {providers.map((p) => (
                    <option value={p} key={p}>
                      {APIs[p].name}
                    </option>
                  ))}
                </select>
              </label>
              <span role="status">{smartSongs(draft, sources).length} matching songs</span>
              <div className="acts">
                {index >= 0 && (
                  <button
                    type="button"
                    className="btn danger"
                    onClick={() => {
                      setRules(rules.filter((_, i) => i !== index));
                      setSelected(0);
                      dismiss();
                    }}
                  >
                    Delete rules
                  </button>
                )}
                <button type="button" className="btn" onClick={dismiss}>
                  Cancel
                </button>
                <button disabled={!draft.name.trim()} className="btn pri">
                  Save
                </button>
              </div>
            </div>
          </Modal>,
          document.body,
        )}
    </>
  );
}
