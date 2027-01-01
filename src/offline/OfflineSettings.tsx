import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useOfflineReady } from '../platform/pwa';
import { bytes, type DeviceAudio } from './DeviceAudio';
import type { Account } from '../account/useAccountLibrary';

export function OfflineSettings({ device, audio }: { device: Account['device']; audio: DeviceAudio }) {
  const startup = useOfflineReady();
  const [usage, setUsage] = useState<StorageEstimate>();
  const [art, setArt] = useState<number>();
  const [persisted, setPersisted] = useState<boolean>();
  const [revision, refresh] = useState(0);
  const covers = 'void-covers-v1';
  useEffect(() => {
    let active = true;
    void navigator.storage
      ?.estimate?.()
      .then((x) => {
        if (active) setUsage(x);
      })
      .catch(() => {});
    void navigator.storage
      ?.persisted?.()
      .then((x) => {
        if (active) setPersisted(x);
      })
      .catch(() => {});
    if ('caches' in window)
      void caches
        .has(covers)
        .then(async (has) => (has ? (await (await caches.open(covers)).keys()).length : 0))
        .then((n) => {
          if (active) setArt(n);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [revision, audio.total, device.savedAt]);
  const pending = device.pending.length;
  const first = device.pending[0]?.change;
  async function toggle() {
    if (
      device.enabled &&
      !window.confirm(
        'Remove the offline library copy for this account? Your cloud library and audio files will stay in place.',
      )
    )
      return;
    try {
      await device.toggleCache(!device.enabled);
    } catch {
      toast.error('Couldn’t update offline storage.');
    }
  }
  async function clearCovers() {
    if (!window.confirm('Remove cached cover images for all accounts in this browser?')) return;
    try {
      await caches.delete(covers);
      refresh((n) => n + 1);
    } catch {
      toast.error('Couldn’t clear artwork.');
    }
  }
  return (
    <section className="offline-settings">
      <h2>Offline & storage</h2>
      <div className="set-row">
        <span>Offline startup</span>
        <b>{startup}</b>
      </div>
      <div className="set-row">
        <span>Keep a library copy</span>
        <button
          className={'switch' + (device.enabled ? ' on' : '')}
          role="switch"
          aria-label="Keep a library copy"
          aria-checked={device.enabled}
          disabled={!device.loaded || !!pending}
          onClick={toggle}
        >
          <i />
        </button>
      </div>
      <p className="hint">
        Liked songs, albums, artists and personal playlists stay in this browser for this account, even after
        sign-out. Turn this off to remove the copy.
      </p>
      {device.enabled && (
        <p className="hint">
          {device.savedAt
            ? 'Last saved ' + new Date(device.savedAt).toLocaleString()
            : 'Connect to save your first library copy.'}
        </p>
      )}
      {device.error && <p role="alert">{device.error}</p>}
      {pending > 0 && (
        <div className="pending-edits" role="status">
          <b>{device.syncing ? 'Syncing…' : pending + ' changes waiting to sync'}</b>
          <p>{device.syncError || 'Keep Void open when your connection returns.'}</p>
          {device.online && !device.syncing && (
            <button className="link-btn" onClick={device.retry}>
              Retry now
            </button>
          )}
          {device.syncError && first && !device.syncing && (
            <button
              className="link-btn"
              onClick={() => {
                if (
                  window.confirm('Discard the first unsynced change (' + first.kind + ')? This cannot be undone.')
                )
                  void device.discardFirst().catch(() => toast.error('Couldn’t discard this change.'));
              }}
            >
              Discard first change
            </button>
          )}
        </div>
      )}
      <div className="set-row">
        <span>Audio files · {bytes(audio.total)}</span>
        <button className="chip" disabled={!audio.files.length || audio.busy} onClick={() => audio.remove()}>
          Remove all files
        </button>
      </div>
      <p className="hint">
        Manage individual files in Library → On this device. Streaming links are never saved as audio.
      </p>
      {art !== undefined && (
        <div className="set-row">
          <span>Cached covers · {art}</span>
          <button className="chip" disabled={!art} onClick={clearCovers}>
            Clear artwork
          </button>
        </div>
      )}
      {usage?.usage !== undefined && usage.quota && (
        <p className="hint">
          Approximate browser storage for Void · {bytes(usage.usage)} of {bytes(usage.quota)}
        </p>
      )}
      {persisted !== undefined && (
        <div className="set-row">
          <span>Storage protection</span>
          {persisted ? (
            <b>Enabled</b>
          ) : (
            <button
              className="chip"
              onClick={async () => {
                try {
                  const result = await navigator.storage.persist();
                  setPersisted(result);
                  if (!result) toast('The browser didn’t grant persistent storage.');
                } catch {
                  toast.error('Persistent storage is unavailable.');
                }
              }}
            >
              Request protection
            </button>
          )}
        </div>
      )}
      <p className="hint">Browsers may free up space automatically. Keep the originals of your files.</p>
    </section>
  );
}
