import { listFiles, readCopy, saveAudio, removeAudio, pendingChanges } from '../../src/offline/deviceStore.ts';
import '../../src/index.tsx';

const send = window.fetch.bind(window);
window.addEventListener('error', (event) => send('/error', { method: 'POST', body: event.message }));
let offline = !!sessionStorage.offline;
Object.defineProperty(navigator, 'onLine', { get: () => !offline });
window.YT = {
  Player: class {
    destroy() {}
    pauseVideo() {}
  },
};
window.fetch = async () => new Response(JSON.stringify({ data: { results: [] }, ads: [] }));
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
  await until(() => button(label), label);
  button(label).click();
  await new Promise((r) => setTimeout(r, 80));
}

async function test() {
  await until(() => document.querySelector('.home-page'), 'Home');
  if (!offline) {
    await navigator.serviceWorker.ready;
    await until(() => navigator.serviceWorker.controller, 'activated worker');
    await until(async () => (await readCopy('sample'))?.liked.length === 1, 'cached library');
    await click('Explore');
    await click('For you');
    // Empty PCM frames for the native audio decoder, with no music or catalog content.
    const data = new Uint8Array(8044),
      view = new DataView(data.buffer);
    const tag = (i, t) => data.set(new TextEncoder().encode(t), i);
    tag(0, 'RIFF');
    tag(8, 'WAVEfmt ');
    tag(36, 'data');
    for (const [i, v] of [
      [4, 8036],
      [16, 16],
      [24, 8000],
      [28, 8000],
      [40, 8000],
    ])
      view.setUint32(i, v, true);
    for (const [i, v] of [
      [20, 1],
      [22, 1],
      [32, 1],
      [34, 8],
    ])
      view.setUint16(i, v, true);
    data.fill(128, 44);
    await saveAudio('sample', new File([data], 'silence.wav', { type: 'audio/wav' }));
    if ((await listFiles('other')).length || (await readCopy('other'))) throw Error('Account isolation failed');
    sessionStorage.offline = 'yes';
    await send('/disconnect', { method: 'POST' });
    location.reload();
    return;
  }
  await until(() => document.querySelector('.offline'), 'offline indicator');
  await until(() => button('On this device · 1'), 'saved audio');
  await click('On this device · 1');
  document.querySelector('[aria-label="Play silence.wav"]').click();
  await until(() => document.querySelector('.file-dock audio')?.currentTime > 0, 'offline playback');
  document.querySelector('[aria-label="Close file player"]').click();
  await click('Playlists');
  await until(() => document.querySelector('.playlist-card b')?.textContent === 'Device test', 'offline playlist');
  await click('Liked songs');
  const unlike = document.querySelector('[aria-label="Remove from liked songs"]');
  if (!unlike) throw Error('Missing cached like');
  unlike.click();
  await until(async () => (await pendingChanges('sample')).length === 1, 'durable edit');
  offline = false;
  window.dispatchEvent(new Event('online'));
  await until(async () => window.synced && (await pendingChanges('sample')).length === 0, 'replayed change');
  await removeAudio('sample');
  if ((await listFiles('sample')).length) throw Error('Audio cleanup failed');
  await send('/pass', { method: 'POST' });
}
test().catch((error) => send('/error', { method: 'POST', body: error.message }));
