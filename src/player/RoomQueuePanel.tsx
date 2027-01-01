import { useState } from 'react';
import { Ic } from '../ui/icons';
import { reactions, type Reaction } from '../domain/roomQueue';
import { getName } from '../domain/display';
import { trackKey } from '../domain/tracks';
import { sourceName } from '../catalog/labels';
import type { SharedQueue } from './useRoomQueue';

const icons: Record<Reaction, string> = { heart: '❤️', fire: '🔥', dance: '🕺', encore: '👏' };
interface Props {
  shared: SharedQueue;
  host: boolean;
  findSong(): void;
}
export function RoomQueuePanel({ shared, host, findSong }: Props) {
  const [stop, setStop] = useState(false);
  const [tab, setTab] = useState<'requests' | 'upcoming'>('requests');
  const { uid, board, playing, perform, busy, accept } = shared;
  if (!board || !playing) return null;
  const { requests, upcoming, accepting } = board;
  const mine = requests.find((entry) => entry.uid === uid);
  return (
    <div className="room-queue">
      <div className="room-current">
        <Ic.radio s={27} />
        <span className="meta">
          <small>Now playing · {sourceName(playing)}</small>
          <b title={getName(playing)}>{getName(playing)}</b>
        </span>
      </div>
      <div role="group" aria-label="React to the current song" className="room-reactions">
        {(Object.keys(reactions) as Reaction[]).map((code) => (
          <button
            key={code}
            title={reactions[code]}
            disabled={busy}
            aria-pressed={board.mine === code}
            aria-label={reactions[code] + ', ' + board.counts[code]}
            onClick={() => perform({ type: 'react', track: trackKey(playing), code })}
          >
            <span aria-hidden="true">{icons[code]}</span>
            {board.counts[code]}
          </button>
        ))}
      </div>
      <div className="room-views" role="group" aria-label="Shared queue">
        <button aria-pressed={tab === 'requests'} onClick={() => setTab('requests')}>
          Requests · {requests.length}
        </button>
        <button aria-pressed={tab === 'upcoming'} onClick={() => setTab('upcoming')}>
          Up next · {upcoming.length}
        </button>
      </div>
      {tab === 'requests' ? (
        <>
          <p className="hint">
            {accepting
              ? 'Vote for one song at a time. The host chooses what plays.'
              : 'Requests are paused. You can still vote.'}
          </p>
          {requests.length > 0 && (
            <ol className="room-picks" aria-label="Song requests">
              {requests.map((entry) => {
                const name = getName(entry.song);
                const own = entry.uid === uid;
                return (
                  <li key={entry.uid + ':' + entry.at}>
                    <div className="room-pick">
                      <button
                        disabled={busy}
                        className="room-vote"
                        aria-pressed={entry.voted}
                        aria-label={
                          'Vote for ' + name + ', ' + entry.votes + (entry.votes === 1 ? ' vote' : ' votes')
                        }
                        onClick={() => perform({ type: 'vote', entry })}
                      >
                        <Ic.down s={17} />
                        {entry.votes}
                      </button>
                      <span className="meta">
                        <b title={name}>{name}</b>
                        <small>
                          {sourceName(entry.song)}
                          {own ? ' · Your request' : ''}
                        </small>
                      </span>
                    </div>
                    {(own || host) && (
                      <div className="room-pick-actions">
                        {host && (
                          <>
                            <button
                              disabled={busy}
                              onClick={() => accept(entry, 'next')}
                              aria-label={'Play next, ' + name}
                            >
                              Play next
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => accept(entry, 'end')}
                              aria-label={'Add to queue, ' + name}
                            >
                              Add to queue
                            </button>
                          </>
                        )}
                        <button
                          disabled={busy}
                          onClick={() => perform({ type: 'remove', entry })}
                          aria-label={(own ? 'Withdraw ' : 'Dismiss ') + name}
                        >
                          {own ? 'Withdraw' : 'Dismiss'}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {accepting && !mine && (
            <div className="room-find">
              <button className="btn" onClick={findSong}>
                <Ic.search s={16} />
                Find a song
              </button>
              <span>
                Open a song’s menu and choose <b>Request in room</b>.
              </span>
            </div>
          )}
        </>
      ) : upcoming.length ? (
        <ol className="room-upcoming" aria-label="Next songs">
          {upcoming.map((song, i) => (
            <li key={trackKey(song) + i}>
              <span>{i + 1}</span>
              <span className="meta">
                <b title={getName(song)}>{getName(song)}</b>
                <small>{sourceName(song)}</small>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="hint">No upcoming tracks in the host’s queue.</p>
      )}
      {host && (
        <div className="room-moderation">
          {stop ? (
            <div>
              <p className="hint">
                Stopping sharing clears all requests, votes and reactions. Playback stays synced.
              </p>
              <div className="room-pick-actions">
                <button onClick={() => setStop(false)}>Keep sharing</button>
                <button disabled={busy} onClick={() => perform({ type: 'disable' })}>
                  Stop and clear
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                className="link-btn"
                disabled={busy}
                onClick={() => perform({ type: 'accepting', value: !accepting })}
              >
                {accepting ? 'Pause requests' : 'Resume requests'}
              </button>
              <button className="link-btn" disabled={busy} onClick={() => setStop(true)}>
                Stop sharing
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
