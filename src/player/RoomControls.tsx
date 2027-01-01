import { RoomQueuePanel } from './RoomQueuePanel';
import Modal from '../ui/Modal';
import { Ic } from '../ui/icons';
import { ShareLink } from '../actions/ShareSong';
import type { RoomControls } from './useRoom';

export function RoomButton({ controls }: { controls: RoomControls }) {
  return (
    <button onClick={controls.open}>
      <Ic.radio s={18} />
      {controls.room ? 'Room controls' : 'Listen together'}
    </button>
  );
}
export function RoomBanner({ controls }: { controls: RoomControls }) {
  if (!controls.room) return null;
  return (
    <div className="session-bar">
      <span role="status">
        {controls.room.role === 'host' ? 'Hosting a listening room' : controls.problem || 'Following the host'}
      </span>
      {controls.room.role === 'guest' && (
        <button className="link-btn" onClick={controls.sync}>
          Sync now
        </button>
      )}
      <button className="link-btn" onClick={controls.open}>
        Room controls
        {!!controls.shared.board?.requests.length && (
          <span className="room-count"> {controls.shared.board.requests.length}</span>
        )}
      </button>
    </div>
  );
}
export function RoomDialog({ controls, findSong }: { controls: RoomControls; findSong(): void }) {
  const { visible, close, invite, room, busy, create, join, leave, sync, problem } = controls;
  if (!visible) return null;
  const host = room?.role === 'host';
  const { shared } = controls;
  const inviteLink = host && (
    <ShareLink title="Listen together on Void" url={location.origin + location.pathname + '#/room/' + room.id} />
  );
  return (
    <Modal titleId="room-title" onClose={close}>
      <h2 id="room-title">
        {host
          ? 'Your listening room'
          : room
            ? 'Listening together'
            : invite
              ? 'Join this room?'
              : 'Listen together'}
      </h2>
      {room && shared.board && (
        <RoomQueuePanel
          host={host}
          shared={shared}
          findSong={() => {
            close();
            findSong();
          }}
        />
      )}
      {room && shared.warning && (
        <p role="alert" className="room-warning">
          {shared.warning}
        </p>
      )}
      {host &&
        (!shared.board ? (
          <>
            <p className="sub">
              Anyone signed in with this link can follow the current song, playback speed and position.
            </p>
            {inviteLink}
            <section className="room-enable">
              <h3>Shared queue</h3>
              <p>
                Share the next three song titles and allow requests, votes and reactions. You choose what plays.
                Participants can see account IDs on interactions.
              </p>
              <button className="btn pri" disabled={shared.busy} onClick={shared.enable}>
                Enable shared queue
              </button>
            </section>
          </>
        ) : (
          <details className="room-invite">
            <summary>Invite friends</summary>
            {inviteLink}
          </details>
        ))}
      {!room && (
        <p className="sub">
          {invite
            ? 'The host controls playback. Joining pauses your player and replaces the queue. Using your own play, pause or seek controls leaves the room. Each song plays through your own provider access. If you interact with a shared queue, signed-in link holders can see your account ID.'
            : 'Invite friends to follow your playback. Signed-in listeners with the link can see your account ID, current song and position. Each person streams separately.'}
        </p>
      )}
      {room && !host && (
        <p className="sub">
          {problem ||
            (shared.board
              ? 'Your account ID is visible to the room when you request, vote or react.'
              : 'The host controls playback. If your browser paused or you fell behind, tap Sync now.')}
        </p>
      )}
      <div className="acts room-footer">
        <button className="btn" onClick={close}>
          {room ? 'Done' : 'Cancel'}
        </button>
        {!room && (
          <button className="btn pri" disabled={busy} onClick={invite ? join : create}>
            {invite ? 'Join room' : busy ? 'Starting…' : 'Start room'}
          </button>
        )}
        {room && !host && (
          <button className="btn pri" onClick={sync}>
            Sync now
          </button>
        )}
        {room && (
          <button className="btn danger" onClick={leave}>
            {host ? 'End room' : 'Leave room'}
          </button>
        )}
      </div>
    </Modal>
  );
}
