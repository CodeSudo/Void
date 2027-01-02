import { checkLargePlaylist } from './large-playlist.js';
import { checkFriends } from './friends.js';
import { checkHistory } from './history.js';
import { checkRooms } from './rooms.js';
import { checkDiscovery } from './discovery.js';
import { checkTools } from './playlist-tools.js';
import { silence, fixtures, checkPersonalization } from './features.js';
import { listFiles, readCopy, pendingChanges } from '../../src/offline/deviceStore.ts';
import '../../src/index.tsx';

const send = window.fetch.bind(window);
// Capture OS control callbacks while retaining Chrome's real Media Session.
const actions = new Map();
const register = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
navigator.mediaSession.setActionHandler = (name, act) => {
  actions.set(name, act);
  register(name, act);
};
window.addEventListener('error', (event) => send('/error', { method: 'POST', body: event.message }));
let offline = location.search === '?offline';
Object.defineProperty(navigator, 'onLine', { get: () => !offline });
function setOnline(connected) {
  offline = !connected;
  window.dispatchEvent(new Event(connected ? 'online' : 'offline'));
}
if (offline)
  localStorage.setItem(
    'void_resume_sample',
    JSON.stringify({
      v: 1,
      queue: [{ id: 'paused', name: 'Paused queue', source: 'youtube' }],
      qIndex: 0,
      position: 0,
    }),
  );
window.YT = {
  Player: class {
    destroy() {}
    pauseVideo() {}
  },
};
window.fetch = fixtures;
const until = async (test, label) => {
  for (let i = 0; i < 160; i++) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw Error('Timed out waiting for ' + label + ' ' + document.body.innerText.slice(0, 500));
};
const button = (label) =>
  Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === label && b.offsetWidth);
async function click(label) {
  const browse = document.querySelector('.browse-library');
  if (
    browse?.offsetWidth &&
    !button(label) &&
    [...document.querySelectorAll('.library-sidebar button')].some((b) => b.textContent === label)
  ) {
    browse.click();
    await until(() => document.querySelector('.library-options'), 'library chooser');
    checkLayout('.library-options');
  }
  await until(() => button(label), label);
  button(label).click();
  await new Promise((r) => setTimeout(r, 80));
  await until(() => !document.querySelector('.page > [aria-busy=true]'), label + ' screen');
}

function checkLayout(selector) {
  const el = document.querySelector(selector);
  if (!el || el.scrollWidth > el.clientWidth + 1)
    throw Error(
      selector +
        ' overflows at ' +
        innerWidth +
        'px, content ' +
        el?.scrollWidth +
        'px vs ' +
        el?.clientWidth +
        'px',
    );
}
async function test() {
  await until(() => document.querySelector('.home-page'), 'Home');
  if (!offline) {
    await navigator.serviceWorker.ready;
    await until(() => navigator.serviceWorker.controller, 'activated worker');
    await until(async () => (await readCopy('sample'))?.liked.length === 1, 'cached library');
    checkLayout('.home-page');
    await click('Explore');
    checkLayout('.home-page');
    await click('For you');
    await checkPersonalization({ until, checkLayout, click, actions, setOnline });
    await checkTools({ until, checkLayout, click, actions });
    await checkDiscovery({ until, checkLayout, click });
    await checkRooms({ until, checkLayout, click, actions });
    await checkHistory({ until, checkLayout, click });
    await checkFriends({ until, checkLayout, click });
    await checkLargePlaylist({ until, click, checkLayout, actions });
    const data = silence(1);
    await click('On this device');
    const input = document.querySelector('.device-files input[type=file]');
    const transfer = new DataTransfer();
    transfer.items.add(new File([data], 'silence.wav', { type: 'audio/wav' }));
    transfer.items.add(new File([data], 'silence2.wav', { type: 'audio/wav' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => document.querySelector('[aria-label="Play silence.wav"]'), 'imported file');
    if ((await listFiles('other')).length || (await readCopy('other'))) throw Error('Account isolation failed');
    await send('/disconnect', { method: 'POST' });
    return;
  }
  await until(() => document.querySelector('.offline'), 'offline indicator');
  await until(() => button('On this device · 2'), 'saved audio');
  checkLayout('.home-page');
  if (!sessionStorage.edit) {
    await click('On this device · 2');
    document.querySelector('[aria-label="Play silence.wav"]').click();
    await until(() => document.querySelector('.file-dock audio')?.currentTime > 0, 'offline playback');
    checkLayout('.file-dock');
    const audio = document.querySelector('.file-dock audio');
    const title = () => navigator.mediaSession.metadata?.title;
    await until(() => title() === 'silence.wav', 'device file media session');
    actions.get('pause')();
    if (!audio.paused) throw Error('Headset pause was ignored');
    actions.get('play')();
    await until(() => !audio.paused, 'headset play');
    actions.get('nexttrack')();
    await until(() => title() === 'silence2.wav', 'headset next file');
    actions.get('previoustrack')();
    await until(() => title() === 'silence.wav', 'headset previous file');
    document.querySelector('[aria-label="Close file player"]').click();
    await until(() => title() === 'Paused queue' && audio.paused, 'restored catalog session');
    await click('Playlists');
    await until(
      () => document.querySelector('.playlist-card b')?.textContent === 'Device test',
      'offline playlist',
    );
    await until(
      () => document.querySelector('.folder-select')?.selectedOptions[0]?.textContent === 'Commute',
      'restored playlist assignment',
    );
    await click('Albums');
    await until(
      () => document.querySelector('.lib .card:disabled b')?.textContent === 'Test single',
      'offline album',
    );
    await click('Liked songs');
    const unlike = document.querySelector('[aria-label="Remove from liked songs"]');
    if (!unlike) throw Error('Missing cached like');
    unlike.click();
    await until(async () => (await pendingChanges('sample')).length === 1, 'durable edit');
    sessionStorage.edit = 'pending';
    location.reload();
    return;
  }
  await until(async () => (await pendingChanges('sample')).length === 1, 'unsynced changes after reload');
  document.querySelector('[aria-label="Settings and account"]').click();
  await until(
    () => document.querySelector('.offline-settings')?.textContent.includes('Ready'),
    'offline settings status',
  );
  checkLayout('.offline-settings');
  setOnline(true);
  await until(async () => window.synced && (await pendingChanges('sample')).length === 0, 'replayed change');
  await until(async () => (await readCopy('sample'))?.liked.length === 0, 'synced library copy');
  window.confirm = () => true;
  await click('Remove all files');
  await until(async () => !(await listFiles('sample')).length, 'managed audio');
  document.querySelector('[aria-label="Keep a library copy"]').click();
  await until(async () => !(await readCopy('sample')), 'library copy clear');
  if ((await listFiles('sample')).length) throw Error('Audio cleanup failed');
  await send('/pass', { method: 'POST' });
}
test().catch((error) => send('/error', { method: 'POST', body: error.message }));
