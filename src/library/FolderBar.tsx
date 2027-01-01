import { useMemo, useState } from 'react';
import { modes, moveList, parseMode, playlistKey, groupPlaylists } from './folders';
import type { CatalogItem } from '../domain/music';
import type { Personal } from './usePersonal';

export function useFolders(items: CatalogItem[], personal: Personal, enabled: boolean) {
  const { folderMode, folders, setFolders } = personal;
  const [selected, select] = useState('');
  const { byList, groups } = useMemo(
    () => groupPlaylists(enabled ? items : [], folders, folderMode),
    [items, folders, folderMode, enabled],
  );
  const active = groups.has(selected) ? selected : '';
  const assignment = (item: CatalogItem) => {
    if (!folders.length || folderMode !== 'manual') return null;
    const key = playlistKey(item);
    return (
      <select
        className="folder-select"
        aria-label={'Folder for ' + item.name}
        value={byList.get(key) ?? ''}
        onChange={(e) => {
          const id = e.target.value;
          setFolders((previous) => moveList(previous, key, id));
        }}
      >
        <option value="">Unfiled</option>
        {folders.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
    );
  };
  return { groups, active, select, assignment, shown: enabled ? (groups.get(active)?.items ?? items) : items };
}
export function FolderBar({
  model,
  personal,
  count,
}: {
  model: ReturnType<typeof useFolders>;
  personal: Personal;
  count: number;
}) {
  const { groups, active, select } = model;
  const { folderMode, setFolderMode, folders, setFolders } = personal;
  const [draft, setDraft] = useState<{ id: string; name: string } | null>(null);
  const current = folders.find((f) => f.id === active);
  const name = draft?.name.trim() || '';
  const exists = folders.some((f) => f.id !== draft?.id && f.name.toLowerCase() === name.toLowerCase());
  function save() {
    if (!draft || !name || exists) return;
    if (draft.id) setFolders(folders.map((f) => (f.id === draft.id ? { ...f, name } : f)));
    else {
      setFolders([...folders, { id: 'f:' + crypto.randomUUID(), name, lists: [] }]);
      select('');
    }
    setDraft(null);
  }
  return (
    <section className="folder-bar" aria-label="Playlist folders">
      <div className="folder-tools">
        <select
          aria-label="Organize playlists"
          value={folderMode}
          onChange={(e) => {
            setFolderMode(parseMode(e.target.value));
            setDraft(null);
            select('');
          }}
        >
          {Object.entries(modes).map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
        {folderMode === 'manual' && !draft && (
          <>
            <button className="link-btn" onClick={() => setDraft({ id: '', name: '' })}>
              New folder
            </button>
            {current && (
              <>
                <button className="link-btn" onClick={() => setDraft({ id: current.id, name: current.name })}>
                  Rename
                </button>
                <button
                  className="link-btn"
                  onClick={() => {
                    if (!window.confirm('Remove “' + current.name + '”? All playlists will stay in your library.'))
                      return;
                    setFolders(folders.filter((f) => f.id !== active));
                    select('');
                  }}
                >
                  Remove folder
                </button>
              </>
            )}
          </>
        )}
        {folderMode !== 'manual' && (
          <small>Groups update with your playlists. More than half the songs must match.</small>
        )}
      </div>
      {draft && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input
            autoFocus
            aria-label="Folder name"
            placeholder="Folder name"
            maxLength={50}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setDraft(null);
            }}
          />
          <button className="chip" disabled={!name || exists}>
            {draft.id ? 'Save name' : 'Create folder'}
          </button>
          <button type="button" className="link-btn" onClick={() => setDraft(null)}>
            Cancel
          </button>
          {exists && <small role="alert">Choose a different folder name.</small>}
          <small>Folders are private to this account on this device.</small>
        </form>
      )}
      {groups.size > 0 && (
        <div className="folder-strip" role="group" aria-label="Filter playlists">
          {[
            ['', 'All', count] as const,
            ...Array.from(groups, ([id, g]) => [id, g.name, g.items.length] as const),
          ].map(([id, title, n]) => (
            <button
              className={'chip' + (id === active ? ' on' : '')}
              key={id}
              aria-pressed={id === active}
              onClick={() => {
                select(id);
                setDraft(null);
              }}
            >
              {title} · {n}
            </button>
          ))}
        </div>
      )}
      {active && !model.shown.length && (
        <p className="hint">Open All and choose a folder below each playlist cover.</p>
      )}
    </section>
  );
}
