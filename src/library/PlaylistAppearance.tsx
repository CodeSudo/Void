import { useState } from 'react';
import type { CatalogItem, Playlist } from '../domain/music';
import { getImg } from '../domain/display';
import { Ic } from '../ui/icons';
import Modal from '../ui/Modal';
import { coverData, playlistProfile } from './playlistProfile';
import type { CollectionActions } from './useCollectionActions';

export function PlaylistCover({ list }: { list: CatalogItem }) {
  return (
    <span
      className={'cover playlist-cover' + (list.image ? '' : ' collage')}
      style={{ '--list-color': list.color }}
    >
      {list.image ? (
        <img src={getImg(list.image)} alt="" loading="lazy" />
      ) : list.songs?.length ? (
        list.songs.slice(0, 4).map((s, i) => <img key={i} src={getImg(s.image)} alt="" loading="lazy" />)
      ) : (
        <Ic.disc s={48} />
      )}
    </span>
  );
}

type Props = { list: Playlist; collection: CollectionActions; close(): void };
export function EditAppearance({ list, collection, close }: Props) {
  const [draft, setDraft] = useState(() => playlistProfile(list));
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const busy = working || collection.savingPlaylist;
  async function upload(file: File) {
    setWorking(true);
    setError('');
    try {
      const cover = await coverData(file);
      setDraft((value) => ({ ...value, cover }));
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof DOMException)
          ? e.message
          : 'Couldn’t read that image. Try another file.',
      );
    } finally {
      setWorking(false);
    }
  }
  return (
    <Modal
      titleId="custom-title"
      as="form"
      onClose={() => !busy && close()}
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          !busy &&
          draft.name.trim() &&
          (await collection.customize(list, {
            ...draft,
            name: draft.name.trim(),
            description: draft.description.trim(),
          }))
        )
          close();
      }}
    >
      <h2 id="custom-title">Edit playlist</h2>
      <div className="list-editor">
        <div className="list-preview">
          <PlaylistCover list={{ ...list, image: draft.cover, color: draft.color }} />
          <div>
            <label>
              Cover image
              <input
                aria-label="Cover image"
                type="file"
                disabled={busy}
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void upload(file);
                }}
              />
            </label>
            {draft.cover ? (
              <button
                className="link-btn"
                type="button"
                disabled={busy}
                onClick={() => setDraft({ ...draft, cover: '' })}
              >
                Use song artwork
              </button>
            ) : (
              <small>JPEG, PNG or WebP · up to 8 MB</small>
            )}
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        <label>
          Name
          <input
            data-autofocus
            required
            maxLength={120}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </label>
        <label>
          Description
          <textarea
            rows={3}
            maxLength={300}
            placeholder="What’s this playlist for?"
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
        </label>
        <div className="list-colors">
          <label>
            Accent color
            <input
              type="color"
              value={draft.color || '#7862dc'}
              onChange={(e) => setDraft({ ...draft, color: e.target.value })}
            />
          </label>
          {draft.color && (
            <button type="button" className="link-btn" onClick={() => setDraft({ ...draft, color: '' })}>
              Reset color
            </button>
          )}
        </div>
      </div>
      <div className="acts">
        <button type="button" className="btn" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button type="submit" className="btn pri" disabled={busy || !draft.name.trim() || draft.name.length > 120}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </Modal>
  );
}
