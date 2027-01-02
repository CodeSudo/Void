import { setSampleList } from './cloud.js';
import { songs, change } from './features.js';

export async function checkLargePlaylist({ until, click, checkLayout, actions }) {
  const tracks = Array.from({ length: 10000 }, (_, i) => ({
    id: 'large-' + i,
    name: 'Recording ' + (i + 1),
    downloadUrl: songs[0].downloadUrl,
  }));
  setSampleList({ name: 'Long drive', songs: tracks });
  await click('Playlists');
  const card = () =>
    [...document.querySelectorAll('.playlist-card b')].find((b) => b.textContent === 'Long drive');
  await until(card, 'large playlist');
  card().click();
  const main = document.querySelector('main');
  const slot = (pos) => main.querySelector('[aria-posinset="' + pos + '"]');
  const title = (pos) => slot(pos)?.querySelector('.meta b')?.textContent;
  const verifyWindow = () => {
    const count = main.querySelectorAll('.detail .row').length;
    if (!count || count > 40) throw Error('Unexpected row count ' + count);
    checkLayout('.detail');
    checkLayout('.song-jump');
  };
  await until(() => slot(1)?.getAttribute('aria-setsize') === '10000', 'large list size');
  verifyWindow();
  main.scrollTop = main.scrollHeight;
  await until(() => title(10000) === 'Recording 10000' && !slot(1), 'scroll to last track');
  verifyWindow();
  main.querySelector('.jump-top').click();
  await until(() => main.scrollTop === 0 && slot(1), 'return to playlist tools');
  change('[aria-label="Sort songs"]', 'recent');
  await until(() => title(1) === 'Recording 10000', 'reverse all 10000 songs');
  change('.song-jump input', '8462');
  await click('Jump');
  await until(
    () => title(8462) === 'Recording 1539' && slot(8462).contains(document.activeElement),
    'jump and focus',
  );
  verifyWindow();
  const focused = document.activeElement;
  const rect = focused.getBoundingClientRect();
  if (rect.top < main.querySelector('.song-jump').getBoundingClientRect().bottom - 2 || rect.bottom > innerHeight)
    throw Error('Jump target obscured');
  if (document.querySelector('.dock [aria-label=Shuffle][aria-pressed=true]'))
    document.querySelector('.dock [aria-label=Shuffle]').click();
  focused.click();
  await until(() => navigator.mediaSession.metadata?.title === 'Recording 1539', 'play from deep in the list');
  actions.get('nexttrack')();
  await until(() => navigator.mediaSession.metadata?.title === 'Recording 1538', 'next song in sorted queue');
  actions.get('pause')();
  main.scrollTop = 0;
  await until(() => slot(1) && slot(8462)?.contains(document.activeElement), 'focused row survives scrolling');
  main.querySelector('[aria-label="Search this playlist"]').focus();
  change('[aria-label="Search this playlist"]', 'Recording 7821');
  await until(
    () =>
      main.querySelector('.detail .row .meta b')?.textContent === 'Recording 7821' &&
      !main.querySelector('.song-jump'),
    'search all rows',
  );
  await click('Back');
  setSampleList(null);
}
