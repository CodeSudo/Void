import { useEffect, useState, useMemo } from 'react';
import { doc, getDocFromServer } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { playlistRef } from './Groups';
import { MAX_VERSIONS, versionIndex, restoreVersion } from './versions';
import { personalReader } from './playlistStorage';
import { type Playlist } from '../domain/music';
import { getName, getDesc } from '../domain/display';
import { usePages } from '../ui/usePages';
import Modal from '../ui/Modal';
import { Ic } from '../ui/icons';

type Preview = { list: Playlist; date: string; reason: string; id: string };
export function VersionHistory({
  list,
  uid,
  close,
  enabled,
}: {
  list: Playlist;
  uid: string;
  close(): void;
  enabled: boolean;
}) {
  const ref = useMemo(() => playlistRef(uid, list), [uid, list]);
  const [log, setLog] = useState<Awaited<ReturnType<typeof versionIndex>>>();
  const [pos, at] = useState(0);
  const [version, preview] = useState<Preview>();
  const [problem, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, ask] = useState(false);
  const key = log?.ids[pos];
  const page = usePages(version?.list.songs.length ?? 0, 'Version songs', 20);
  useEffect(() => {
    let active = true;
    void versionIndex(ref)
      .then((result) => {
        if (active) setLog(result);
      })
      .catch(() => {
        if (active) fail('Couldn’t load versions. Check your connection and try again.');
      });
    return () => {
      active = false;
    };
  }, [ref]);
  useEffect(() => {
    if (!key) return;
    let active = true;
    const load = async () => {
      const snap = await getDocFromServer(doc(ref, 'versions', key));
      const raw = snap.data();
      if (!raw) throw Error('missing');
      const saved = await personalReader().read(snap, ref);
      if (active)
        preview({
          id: key,
          list: saved,
          date: raw.at.toDate().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }),
          reason: raw.reason,
        });
    };
    void load().catch(() => {
      if (active) fail('Couldn’t preview this version. Reopen history for the latest edits.');
    });
    return () => {
      active = false;
    };
  }, [key, ref]);
  const restore = async () => {
    if (!key || !log || !enabled || busy || version?.id !== key) return;
    setBusy(true);
    try {
      if (!(await restoreVersion(ref, key, log.basis)))
        return fail('This playlist changed. Reopen history to review the latest edits.');
      toast.success('Version restored. The previous playlist is saved in history.');
      close();
    } catch {
      fail('Couldn’t restore this version. Reopen history and try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal titleId="versions-head" onClose={() => !busy && close()}>
      <section className="playlist-history">
        <h2 id="versions-head">{confirm ? 'Restore this version?' : 'Version history'}</h2>
        <p className="hint">
          {confirm
            ? 'This replaces the current songs and playlist details. Your current version will be saved, and access permissions stay as they are.'
            : 'Review up to ' + MAX_VERSIONS + ' previous edits to ' + list.name + '.'}
        </p>
        {problem ? (
          <p role="alert" className="hint">
            {problem}
          </p>
        ) : log && !log.ids.length ? (
          <p className="empty">Your next edit will save a version here.</p>
        ) : (
          <>
            {log && !confirm && (
              <label className="version-picker">
                Previous versions
                <select
                  aria-label="Previous versions"
                  value={pos}
                  onChange={(e) => {
                    at(Number(e.target.value));
                    page.show(0);
                  }}
                >
                  {log.ids.map((id, i) => (
                    <option key={id} value={i}>
                      {i ? i + 1 + ' edits ago' : 'Latest edit'}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {version && version.id === key ? (
              <div className="version-preview">
                <small>
                  {version.reason} · {version.date}
                </small>
                <div className="version-name" style={{ borderColor: version.list.color || 'var(--accent)' }}>
                  {version.list.image && typeof version.list.image === 'string' && (
                    <img src={version.list.image} alt="" />
                  )}
                  <div>
                    <b>{version.list.name}</b>
                    <p>
                      {version.list.songs.length} {version.list.songs.length === 1 ? 'song' : 'songs'}
                    </p>
                  </div>
                </div>
                {version.list.description && <p className="hint">{version.list.description}</p>}
                {!confirm && (
                  <>
                    {page.controls}
                    <ol start={page.start + 1}>
                      {version.list.songs.slice(page.start, page.end).map((song, i) => (
                        <li key={i}>
                          {getName(song)} <small>{getDesc(song)}</small>
                        </li>
                      ))}
                    </ol>
                  </>
                )}
              </div>
            ) : (
              <p role="status">Loading version…</p>
            )}
          </>
        )}
        <div className="acts">
          <button className="btn" disabled={busy} onClick={() => (confirm && !problem ? ask(false) : close())}>
            {confirm && !problem ? 'Cancel' : 'Close'}
          </button>
          {!problem && version && version.id === key && (
            <button
              className="btn pri"
              disabled={busy || !enabled}
              onClick={() => (confirm ? void restore() : ask(true))}
            >
              <Ic.undo s={17} />
              {busy ? 'Restoring…' : confirm ? 'Confirm restore' : 'Restore version'}
            </button>
          )}
        </div>
      </section>
    </Modal>
  );
}
