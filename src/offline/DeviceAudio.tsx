import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Ic } from '../ui/icons';
import { usePages } from '../ui/usePages';
import type { Player } from '../player/usePlayer';
import { listFiles, readAudio, removeAudio, saveAudio, type FileInfo } from './deviceStore';

export const bytes = (value: number) =>
  value >= 1024 ** 3
    ? (value / 1024 ** 3).toFixed(1) + ' GB'
    : value >= 1024 ** 2
      ? (value / 1024 ** 2).toFixed(1) + ' MB'
      : Math.ceil(value / 1024) + ' KB';

// Device files never become catalog tracks. Keep names, bytes and object URLs
// out of Firestore, lyrics lookups, shared queues, rooms and listening stats.
export function useDeviceAudio(uid: string, player: Player) {
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [current, setCurrent] = useState<FileInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const audio = player.deviceAudioRef;
  const request = useRef(0);
  const url = useRef('');
  const index = files.findIndex((item) => item.id === current?.id);
  const load = async () => {
    const all = await listFiles(uid);
    setFiles(all.sort((a, b) => a.added - b.added || a.name.localeCompare(b.name)));
  };
  function release() {
    ++request.current;
    const el = audio.current;
    if (el && url.current) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = '';
  }
  function close() {
    release();
    setCurrent(null);
  }
  useEffect(() => {
    void load().catch(() => setProblem('This browser can’t store audio. Allow site storage and try again.'));
  }, [uid]);
  useLayoutEffect(() => release, [uid]);
  useEffect(() => {
    if (audio.current) audio.current.volume = player.volume;
  }, [audio, player.volume]);
  useEffect(() => {
    if (audio.current) audio.current.muted = player.muted;
  }, [audio, player.muted]);
  useEffect(() => {
    if (!audio.current) return;
    audio.current.defaultPlaybackRate = player.speed;
    audio.current.playbackRate = player.speed;
  }, [audio, player.speed]);
  useEffect(() => {
    if (player.isPlaying || player.ad || player.buffering) close();
  }, [player.isPlaying, player.ad, player.buffering]);

  async function play(file: FileInfo) {
    if (player.ad) return;
    player.requestPlayback(false);
    const token = ++request.current;
    try {
      const blob = await readAudio(uid, file.id);
      const el = audio.current;
      if (token !== request.current || !el) return;
      if (!blob) throw Error('Missing file');
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = URL.createObjectURL(blob);
      setCurrent(file);
      el.src = url.current;
      await el.play();
    } catch (e) {
      if (token === request.current && !(e instanceof DOMException && e.name === 'NotAllowedError'))
        toast.error('Couldn’t play that file. Try a format supported by your browser.');
    }
  }

  async function add(picked: File[]) {
    if (!picked.length || busy) return;
    setBusy(true);
    setProblem('');
    let failures = 0;
    try {
      for (const file of picked) {
        try {
          await saveAudio(uid, file);
        } catch {
          failures++;
        }
      }
      await load();
      if (failures) setProblem('Couldn’t save ' + failures + ' file(s). Check the format and free storage.');
      else toast.success('Saved for offline playback');
    } catch {
      setProblem('Couldn’t read device storage.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(file?: FileInfo) {
    if (
      busy ||
      !window.confirm(
        file
          ? 'Remove this local copy of “' + file.name + '”?'
          : 'Remove all audio saved for this account on this device? Your original files will stay in place.',
      )
    )
      return;
    setBusy(true);
    if (!file || file.id === current?.id) close();
    try {
      await removeAudio(uid, file?.id);
      await load();
      setProblem('');
    } catch {
      toast.error('Couldn’t remove the saved files.');
    } finally {
      setBusy(false);
    }
  }
  function step(offset: number) {
    if (index >= 0 && files[index + offset]) void play(files[index + offset]);
  }
  const transport = {
    get playing() {
      return !!audio.current && !audio.current.paused;
    },
    requestPlayback(playing: boolean) {
      const el = audio.current;
      if (!el || !url.current) return;
      if (!playing) el.pause();
      else
        void el.play().catch(() => {
          if (el.src === url.current && url.current) toast.error('Couldn’t resume this file.');
        });
    },
    next: () => step(1),
    previous: () => step(-1),
  };
  return {
    transport,
    files,
    current,
    index,
    busy,
    problem,
    play,
    add,
    remove,
    close,
    audio,
    total: files.reduce((n, file) => n + file.size, 0),
  };
}

export type DeviceAudio = ReturnType<typeof useDeviceAudio>;

export function DeviceDock({ device }: { device: DeviceAudio }) {
  const { current, index, files, transport } = device;
  return (
    <div className="dock file-dock" hidden={!current}>
      <div className="meta">
        <small>On this device</small>
        <b>{current?.name}</b>
      </div>
      <audio controls ref={device.audio} preload="metadata" onEnded={transport.next} />
      <div className="file-actions">
        <button aria-label="Previous file" disabled={index <= 0} onClick={transport.previous}>
          <Ic.prev />
        </button>
        <button aria-label="Next file" disabled={!files[index + 1]} onClick={transport.next}>
          <Ic.next />
        </button>
        <button aria-label="Close file player" onClick={device.close}>
          <Ic.x />
        </button>
      </div>
    </div>
  );
}

export function DeviceFiles({ device }: { device: DeviceAudio }) {
  const { files, problem, current, busy } = device;
  const [query, setQuery] = useState('');
  const filtered = files.filter((file) => file.name.toLowerCase().includes(query.trim().toLowerCase()));
  const page = usePages(filtered.length, 'Audio files', 50);
  return (
    <section className="device-files">
      <div className="file-import">
        <div>
          <h2>On this device</h2>
          <p>Choose audio you own or have permission to save offline. Your files stay in this browser.</p>
        </div>
        <label className="btn pri">
          <Ic.plus s={18} />
          {busy ? 'Saving…' : 'Add audio files'}
          <input
            className="sr"
            type="file"
            accept="audio/*,.mp3,.flac,.m4a,.wav,.ogg,.opus,.aac"
            multiple
            disabled={busy}
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              e.target.value = '';
              void device.add(picked);
            }}
          />
        </label>
      </div>
      {problem && <p role="alert">{problem}</p>}
      {files.length > 0 && (
        <>
          <div className="library-tools">
            <div className="library-filter">
              <Ic.search s={19} />
              <input
                aria-label="Find audio files"
                placeholder="Find a file"
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  page.show(0);
                }}
              />
            </div>
            <b>
              {files.length} files · {bytes(device.total)}
            </b>
          </div>
          {page.controls}
          <div className="rows one">
            {filtered.slice(page.start, page.end).map((file) => (
              <div className={'row' + (current?.id === file.id ? ' on' : '')} key={file.id}>
                <button className="row-main" aria-label={'Play ' + file.name} onClick={() => device.play(file)}>
                  <span className="pbtn">
                    <Ic.play s={16} />
                  </span>
                  <span className="meta">
                    <b>{file.name}</b>
                    <small>{bytes(file.size)} · Saved offline</small>
                  </span>
                </button>
                <div className="row-acts">
                  <button disabled={busy} aria-label={'Remove ' + file.name} onClick={() => device.remove(file)}>
                    <Ic.trash s={18} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          {!filtered.length && <p className="empty">No files match that search.</p>}
        </>
      )}
    </section>
  );
}
