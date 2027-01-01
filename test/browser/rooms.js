import { getTestRoom, setTestRoom, roomId } from './cloud.js';
import { change } from './features.js';
const find = (selector) => document.querySelector(selector);
const label = (name) => find('[aria-label="' + name + '"]');
const activeRoom = () =>
  Array.from(document.querySelectorAll('.session-bar button')).find((b) =>
    b.textContent.includes('Room controls'),
  );

export async function checkRooms({ click, until, checkLayout, actions }) {
  await click('Home');
  await until(() => label('Play First by Sample'), 'play before starting a room');
  label('Play First by Sample').click();
  await until(() => navigator.mediaSession.metadata?.title === 'First', 'host playing');
  actions.get('pause')();
  find('.dock-track').click();
  await click('Listen together');
  await click('Start room');
  await until(() => getTestRoom()?.ownerUid === 'sample' && find('.room-enable'), 'new private queue');
  if (getTestRoom().social) throw Error('Queue shared without opt-in');
  await click('Enable shared queue');
  await until(() => find('.room-reactions'), 'shared room');
  const room = getTestRoom();
  if (room.social.upcoming.some((song) => 'downloadUrl' in song || 'image' in song))
    throw Error('Leaked song metadata');
  const pick = { id: 'window', source: 'saavn', name: 'Window', at: Date.now() - 1000 };
  setTestRoom({ ...room, social: { ...room.social, requests: { guest: pick } } });
  await until(() => label('Play next, Window'), 'host review');
  checkLayout('.room-queue');
  checkLayout('.modal-box');
  label('Vote for Window, 0 votes').click();
  await until(() => label('Vote for Window, 1 vote')?.getAttribute('aria-pressed') === 'true', 'vote');
  label('Fire, 0').click();
  await until(() => label('Fire, 1')?.getAttribute('aria-pressed') === 'true', 'reaction');
  await click('Pause requests');
  if (getTestRoom().social.accepting) throw Error('Host could not pause requests');
  await click('Resume requests');
  label('Play next, Window').click();
  await until(() => getTestRoom()?.social.upcoming[0]?.id === 'window' && !find('.room-picks'), 'host approval');
  find('.room-views button:last-child').click();
  await until(() => find('.room-upcoming .meta b')?.textContent === 'Window', 'new queue preview');
  checkLayout('.room-upcoming');
  const snapshot = getTestRoom();
  await click('Stop sharing');
  await click('Stop and clear');
  await until(() => !getTestRoom().social && find('.room-enable'), 'sharing stopped');
  await click('End room');
  await until(() => !getTestRoom(), 'room deleted');
  label('Close now playing').click();

  setTestRoom({
    ...snapshot,
    ownerUid: 'another',
    playing: false,
    position: 0,
    updatedAt: Date.now(),
    social: { ...snapshot.social, upcoming: [], votes: {}, reactions: {} },
  });
  location.hash = '#/room/' + roomId;
  await click('Join room');
  await until(() => activeRoom(), 'guest banner');
  activeRoom().click();
  await until(() => find('.room-queue'), 'guest room');
  if (find('.room-moderation') || find('.room-enable')) throw Error('Guest has host controls');
  await click('Find a song');
  await until(() => find('.catalog-search'), 'find song without leaving');
  change('[aria-label="Search music"]', 'Window');
  await until(() => label('Search music').value === 'Window', 'request title');
  label('Submit search').click();
  await until(() => label('More options for Window'), 'request from search');
  label('More options for Window').click();
  await click('Request in room');
  await until(() => getTestRoom().social.requests.sample?.id === 'window', 'guest request');
  activeRoom().click();
  await until(() => label('Withdraw Window'), 'guest withdrawal');
  if (label('Play next, Window') || getTestRoom().playing) throw Error('Guest changed playback');
  label('Withdraw Window').click();
  await until(() => !getTestRoom().social.requests.sample, 'withdrawn');
  const changed = getTestRoom();
  setTestRoom({
    ...changed,
    social: { ...changed.social, reactions: { host: { track: 'saavn:r0', code: 'heart' } } },
  });
  await until(() => label('Love, 1'), 'incoming reaction');
  await click('Leave room');
  await until(() => !activeRoom() && !find('.room-queue'), 'guest left');
  setTestRoom(null);
  await click('Library');
}
