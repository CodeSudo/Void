import { useEffect, useRef, useState, useContext } from 'react';
import { LyricsContext, matchedSongs, type SongMatch } from './lyricIndex';
import { auth } from '../platform/firebase';
import Modal from '../ui/Modal';
import { Ic } from '../ui/icons';

type State = 'idle' | 'loading' | 'ready' | 'local' | 'limited' | 'failed';
interface Props {
  close(): void;
  search(term: string): void;
  initial: string;
}
export default function LyricFinder({ close, search, initial }: Props) {
  const index = useContext(LyricsContext);
  const [phrase, setPhrase] = useState(initial.slice(0, 160));
  const [state, setState] = useState<State>('idle');
  const [remote, setRemote] = useState<SongMatch[]>([]);
  const pending = useRef<AbortController>();
  const query = phrase.trim();
  const rows = matchedSongs(index?.find(query) ?? [], remote);
  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = undefined;
    },
    [],
  );
  const lookup = async () => {
    if (query.length < 4 || state === 'loading') return;
    const request = new AbortController();
    pending.current = request;
    setState('loading');
    setRemote([]);
    const timer = setTimeout(() => request.abort(), 9500);
    try {
      if (!navigator.onLine || !auth.currentUser) {
        setState('local');
        return;
      }
      const token = await auth.currentUser.getIdToken();
      const response = await fetch('/api/lyric-search', {
        method: 'POST',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ phrase: query }),
        signal: request.signal,
      });
      if (pending.current !== request) return;
      if (response.status === 429) {
        setState('limited');
        return;
      }
      if (response.status === 404 || response.status === 405) {
        setState('local');
        return;
      }
      if (!response.ok) throw Error();
      const data = await response.json();
      if (pending.current !== request) return;
      if (!data?.available) {
        setState('local');
        return;
      }
      setRemote(matchedSongs([], data.tracks));
      setState('ready');
    } catch {
      if (pending.current === request) setState('failed');
    } finally {
      clearTimeout(timer);
    }
  };
  const choose = (term: string) => {
    close();
    search(term);
  };
  return (
    <Modal
      titleId="lyric-find-title"
      onClose={close}
      as="form"
      onSubmit={(e) => {
        e.preventDefault();
        void lookup();
      }}
    >
      <div className="lyric-finder">
        <div className="choice-heading">
          <h2 id="lyric-find-title">Find by lyrics</h2>
          <button type="button" aria-label="Close lyric search" onClick={close}>
            <Ic.x />
          </button>
        </div>
        <p className="hint">
          Type a line you remember. Lyrics opened this session match as you type. Submit to check the online index
          where available.
        </p>
        <label>
          Words you remember
          <input
            value={phrase}
            autoComplete="off"
            maxLength={160}
            data-autofocus
            onChange={(e) => {
              pending.current?.abort();
              pending.current = undefined;
              setRemote([]);
              setState('idle');
              setPhrase(e.target.value);
            }}
          />
        </label>
        <button type="submit" className="btn pri" disabled={query.length < 4 || state === 'loading'}>
          <Ic.search s={16} />
          {state === 'loading' ? 'Looking up songs…' : 'Find songs'}
        </button>
        <p className="hint" role="status">
          {state === 'local'
            ? 'Only lyrics opened this session are searchable here.'
            : state === 'failed'
              ? 'Online lookup is unavailable. Try again later.'
              : state === 'limited'
                ? 'Please wait a minute before searching online again.'
                : state === 'ready' && !rows.length
                  ? 'No matching songs found. Try a longer phrase.'
                  : rows.length
                    ? 'Choose a song to search the catalog.'
                    : ''}
        </p>
        {rows.map((row) => (
          <button
            key={JSON.stringify([row.name, row.artist])}
            className="lyric-match"
            type="button"
            onClick={() => choose([row.name, row.artist].filter(Boolean).join(' '))}
          >
            <span className="hint-text">
              <b>{row.name}</b>
              <small>{row.artist}</small>
            </span>
            <Ic.search s={16} />
          </button>
        ))}
        {query.length >= 4 && state !== 'loading' && state !== 'idle' && (
          <button className="link-btn" type="button" onClick={() => choose(query)}>
            Try these words in music search
          </button>
        )}
      </div>
    </Modal>
  );
}
