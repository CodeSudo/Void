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
      </button>
    </div>
  );
}
export function RoomDialog({ controls }: { controls: RoomControls }) {
  const { visible, close, invite, room, busy, create, join, leave, sync, problem } = controls;
  if (!visible) return null;
  const host = room?.role === 'host';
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
      {host && (
        <>
          <p className="sub">
            Anyone signed in with this link can follow your current song, playback speed and position. End the room
            to close the link.
          </p>
          <ShareLink
            title="Listen together on Void"
            url={location.origin + location.pathname + '#/room/' + room.id}
          />
        </>
      )}
      {!room && (
        <p className="sub">
          {invite
            ? 'The host controls playback. Joining pauses your player and replaces the queue. Using your own play, pause or seek controls leaves the room. Each song plays through your own provider access.'
            : 'Invite friends to follow your playback. Signed-in listeners with the link can see your account ID, current song and position. Each person streams separately.'}
        </p>
      )}
      {room && !host && (
        <p className="sub">
          {problem || 'The host controls playback. If your browser paused or you fell behind, tap Sync now.'}
        </p>
      )}
      <div className="acts">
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
