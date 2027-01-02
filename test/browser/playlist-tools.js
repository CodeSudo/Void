import { checkCardFile } from './friends.js';
import { setSampleList } from './cloud.js';
import { songs, change } from './features.js';

const find = (selector) => document.querySelector(selector);
const label = (name) => find('[aria-label="' + name + '"]');
const key = (key, opts = {}) =>
  document.activeElement.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...opts }),
  );
function swipe(selector, x, y) {
  const el = find(selector);
  for (const [event, dx, dy] of [
    ['pointerdown', 0, 0],
    ['pointermove', x / 2, y / 2],
    ['pointerup', x, y],
  ])
    el.dispatchEvent(
      new PointerEvent(event, {
        pointerType: 'touch',
        pointerId: 4,
        isPrimary: true,
        bubbles: true,
        clientX: 150 + dx,
        clientY: 150 + dy,
      }),
    );
}

export async function checkTools({ until, checkLayout, click, actions }) {
  const art = document.createElement('canvas');
  art.width = art.height = 64;
  const ctx = art.getContext('2d');
  ctx.fillStyle = '#5741cf';
  ctx.fillRect(0, 0, 64, 64);
  const one = { ...songs[0], album: { name: 'Test Album' }, image: art.toDataURL() };
  const missing = { id: 'missing', source: 'saavn', name: 'Missing', primaryArtists: 'Sample' };
  setSampleList({ name: 'Check playlist', songs: [one, songs[1], one, missing, one] });
  await click('Library');
  await click('Playlists');
  const openCommands = async (term) => {
    key('k', { ctrlKey: true });
    await until(() => find('#quick-choices'), 'command palette');
    change('.modal [role=combobox]', term);
    await until(() => find('#command-0')?.textContent.includes(term), 'local match for ' + term);
    key('Enter');
  };
  await openCommands('Check playlist');
  await until(() => label('Search this playlist'), 'playlist tools');
  label('Search this playlist').focus();
  key('?', { shiftKey: true });
  if (find('#quick-choices')) throw Error('Typing opened shortcuts');
  key('q');
  if (find('.np.open')) throw Error('Typing opened the queue');
  label('Search this playlist').blur();
  checkLayout('.detail');
  checkLayout('.playlist-tools');
  change('[aria-label="Sort songs"]', 'recent');
  await until(() => find('.row .meta b')?.textContent === 'First', 'reverse order');
  change('[aria-label="Search this playlist"]', 'Test album');
  await until(() => document.querySelectorAll('.detail .row').length === 3, 'album matches');
  find('.detail .row [aria-label="Remove from playlist"]').click();
  await until(() => document.querySelectorAll('.detail .row').length === 2, 'remove by original index');
  await click('Clear filters');
  await until(() => find('.detail .row .meta b')?.textContent === 'Missing', 'saved occurrence removed');
  await click('Duplicates (1)');
  checkLayout('.modal-box');
  await click('Remove 1 repeat');
  await until(() => document.querySelectorAll('.detail .row').length === 3, 'repeat removal');
  await click('Playback issues (1)');
  await click('Find replacement');
  await until(() => find('.list-review input[type=radio]'), 'repair candidates');
  if (find('.list-review input').checked) throw Error('Unexpected automatic replacement');
  change('[aria-label="Replacement search"]', 'Backup');
  find('.repair-search button').click();
  await until(() => find('.list-review')?.textContent.includes('Backup'), 'YouTube fallback');
  change('[aria-label="Replacement search"]', 'Missing');
  find('.repair-search button').click();
  await until(() => find('.list-review')?.textContent.includes('Missing'), 'JioSaavn choice');
  find('.list-review input').click();
  await click('Replace song');
  await until(() => !find('.modal') && !find('.issue-row'), 'reviewed replacement');
  await click('Clear filters');
  const options = async () => {
    label('Playlist options').click();
    await until(() => find('#list-options-title'), 'playlist options');
  };
  await options();
  await click('Edit playlist');
  const bounds = find('.modal-box').getBoundingClientRect();
  if (bounds.top < 0 || bounds.bottom > innerHeight) throw Error('Clipped playlist editor');
  const upload = new DataTransfer();
  upload.items.add(
    new File([await new Promise((resolve) => art.toBlob(resolve))], 'cover.png', { type: 'image/png' }),
  );
  label('Cover image').files = upload.files;
  label('Cover image').dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => find('.list-preview img')?.src.startsWith('data:image/jpeg'), 'compressed cover');
  change('.list-editor textarea', 'Description check');
  change('.list-editor input[type=color]', '#3366cc');
  checkLayout('.list-editor');
  await click('Save changes');
  await until(() => find('.list-description')?.textContent === 'Description check', 'customization');
  await options();
  await click('Version history');
  await until(() => find('.version-preview ol'), 'previous version');
  checkLayout('.playlist-history');
  await click('Restore version');
  await click('Confirm restore');
  await until(() => !find('.modal') && !find('.list-description'), 'restore previous details');
  await options();
  await click('Version history');
  await until(() => find('.version-preview')?.textContent.includes('Description check'), 'undo preview');
  await click('Restore version');
  await click('Confirm restore');
  await until(() => find('.list-description')?.textContent === 'Description check', 'undo restore');
  change('[aria-label="Sort songs"]', 'saved');
  await until(() => find('.detail .row .meta b')?.textContent === 'First', 'saved order');
  const note = async () => {
    find('.detail .song-more').click();
    await click('Playlist note');
    await until(() => find('.playlist-note textarea:enabled'), 'private note');
  };
  await note();
  change('.playlist-note textarea', 'Trip to the coast');
  await click('Save note');
  await until(() => !find('.song-sheet'), 'note saved');
  await note();
  if (find('.playlist-note textarea').value !== 'Trip to the coast') throw Error('Playlist note not saved');
  await click('Delete note');
  await until(() => !find('.song-sheet'), 'note deleted');
  find('.detail .song-more').click();
  await click('Share');
  await click('Create music card');
  await until(() => find('.music-print canvas')?.width === 1080, 'song print');
  await click('Dusk');
  checkLayout('.music-print');
  await checkCardFile('void-song.png', until);
  label('Close song menu').click();
  find('.detail .btn.pri').click();
  const title = () => navigator.mediaSession.metadata?.title;
  await until(() => title() === 'First', 'playlist playback');
  key('?', { shiftKey: true });
  await until(() => find('#command-title')?.textContent === 'Keyboard shortcuts', 'keyboard help');
  checkLayout('.command-heading');
  change('.modal [role=combobox]', 'queue');
  await until(() => find('#command-0 kbd')?.textContent === 'Q', 'shortcut filtering');
  key('k', { metaKey: true });
  await until(() => find('#command-title')?.textContent === 'Quick commands', 'all commands');
  key('Escape');
  await until(() => !find('#quick-choices'), 'close help');
  key('ArrowDown');
  await until(() => Number(label('Volume').value) === 0.95, 'volume decrease');
  key('ArrowUp');
  await until(() => Number(label('Volume').value) === 1, 'volume increase');
  swipe('.dock-track', -90, 0);
  await until(() => title() === 'Second', 'swipe to next');
  swipe('.dock-track', 84, 0);
  await until(() => title() === 'First', 'swipe to previous');
  actions.get('pause')();
  swipe('.dock-track', 0, -80);
  await until(() => find('.np.open .np-wash img'), 'expanded artwork');
  key('l');
  await until(() => find('.lyrics-full .lrc button'), 'fullscreen timed text');
  label('Larger lyrics').click();
  await until(() => getComputedStyle(find('.lrc button')).fontSize === '36px', 'larger lyrics');
  checkLayout('.lyrics-heading');
  find('.lyrics-heading .reset-size').click();
  await until(
    () =>
      getComputedStyle(find('.lrc button')).fontSize === '32px' &&
      localStorage.getItem('void_lyrics_size') === '32',
    'reset lyric size',
  );
  checkLayout('.lyrics-transport');
  key('Escape');
  await until(() => !find('.lyrics-full') && find('.np.open'), 'back to lyrics');
  key('q');
  await until(() => find('.queue-list'), 'queue shortcut');
  const tabs = find('#tab-queue');
  tabs.focus();
  const arrow = (key) =>
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  arrow('ArrowRight');
  await until(
    () =>
      document.activeElement.id === 'tab-lyrics' &&
      find('[role=tabpanel]')?.getAttribute('aria-labelledby') === 'tab-lyrics',
    'keyboard lyrics tab',
  );
  arrow('Home');
  await until(() => document.activeElement.id === 'tab-queue' && find('.queue-list'), 'keyboard queue tab');
  key('s');
  await until(
    () => find('.np .ctl [aria-label=Shuffle]')?.getAttribute('aria-pressed') === 'true',
    'shuffle shortcut',
  );
  const expected = document.querySelectorAll('.queue-list .row-main b')[1].textContent;
  key('n');
  await until(() => title() === expected, 'shuffle matches visible next song');
  actions.get('pause')();
  key('Escape');
  await until(() => !find('.np.open'), 'closed player');
  label('Open mini player').click();
  await until(() => find('.mini-cover')?.offsetWidth, 'mini artwork');
  swipe('.mini-cover', 80, 0);
  await until(() => title() === 'First', 'mini previous');
  actions.get('pause')();
  swipe('.mini-disc', 0, -80);
  await until(() => find('.np.open'), 'mini expand');
  label('Close now playing').click();
  label('Close mini player').click();
  await options();
  await click('Delete');
  await click('Delete playlist');
  await click('Recently deleted');
  await until(() => label('Restore Check playlist'), 'trash');
  label('Restore Check playlist').click();
  await until(() => !label('Restore Check playlist'), 'restored');
  await openCommands('Check playlist');
  await until(
    () =>
      find('.list-description')?.textContent === 'Description check' &&
      document.querySelectorAll('.detail .row').length === 3,
    'recovered playlist',
  );
  setSampleList(null);
  await click('Library');
}
