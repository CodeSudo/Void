import { change } from './features.js';

const find = (selector) => document.querySelector(selector);
const label = (name) => find('[aria-label="' + name + '"]');
export async function checkDiscovery({ until, checkLayout, click }) {
  await click('Home');
  if (find('.regional-charts')) throw Error('Charts should stay in Explore');
  await click('Explore');
  await until(() => find('.regional-list button')?.textContent === 'Hindi Daily Top 10', 'daily charts');
  change('.chart-controls select', 'tamil');
  await click('Weekly');
  await until(() => find('.regional-list button')?.textContent === 'Tamil Weekly Top 10', 'weekly charts');
  checkLayout('.regional-charts');
  await click('Tamil Weekly Top 10');
  await until(() => find('.detail .row .meta b')?.textContent === 'First', 'chart contents');
  await click('Search');
  await until(() => document.querySelectorAll('.mood svg').length === 6, 'illustrated mood buttons');
  checkLayout('.moods');
  checkLayout('.search-shortcuts');
  find('.weekly').click();
  await until(() => document.querySelectorAll('.detail .row').length === 30, 'weekly recommendations');
  await click('Smart Shuffle');
  await until(() => find('.dock [aria-label="Pause"]'), 'smart shuffle playing');
  find('.dock [aria-label="Pause"]').click();
  label('Queue').click();
  await until(() => find('.queue-list')?.textContent.includes('Suggested · '), 'smart shuffle suggestions');
  find('.np.open [aria-label="Shuffle"]').click();
  await until(
    () => find('.queue-list') && !find('.queue-list').textContent.includes('Suggested · '),
    'shuffle off',
  );
  label('Close now playing').click();
  await click('Search');
  const submit = async (term) => {
    change('[aria-label="Search music"]', term);
    await until(() => label('Search music').value === term, 'query');
    label('Submit search').click();
    await until(
      () =>
        find('.search-summary')?.textContent.includes('Results for') &&
        find('.search-summary')?.textContent.includes(term),
      'search results',
    );
  };
  find('.find-lyrics').click();
  await until(() => find('.lyric-finder input'), 'lyric finder');
  change('.lyric-finder input', 'Test line two');
  await until(() => find('.lyric-match')?.textContent.includes('First'), 'session lyric match');
  await click('Find songs');
  await until(
    () => find('.lyric-finder [role=status]').textContent.includes('Only lyrics'),
    'unconfigured lyric index',
  );
  change('.lyric-finder input', 'Fictional words');
  await click('Find songs');
  await until(() => find('.lyric-match')?.textContent.includes('Window'), 'online lyric results');
  checkLayout('.lyric-finder');
  find('.lyric-match').click();
  await until(() => find('.search-summary')?.textContent.includes('Window Sample'), 'search from lyric result');
  const field = label('Search music');
  field.focus();
  change('[aria-label="Search music"]', 'Nova');
  await until(
    () => find('#search-suggestions img') && find('#search-suggestions').textContent.includes('Nova Artist'),
    'live suggestions',
  );
  checkLayout('#search-suggestions');
  const key = (k) =>
    field.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  key('ArrowDown');
  await until(() => field.getAttribute('aria-activedescendant') === 'hint-0', 'keyboard suggestion');
  key('Escape');
  await until(() => !find('#search-suggestions'), 'close suggestions');
  await submit('Arjit Sing');
  await until(() => find('.spelling button')?.textContent === 'Arijit Singh', 'spelling correction');
  find('.spelling button').click();
  await until(() => field.value === 'Arijit Singh', 'confirm spelling');
  await submit('कुमार सानू');
  await until(() => find('.search-recordings')?.textContent.includes('Result songs'), 'search across scripts');
  checkLayout('.search-categories');
  for (const name of ['Artists', 'Albums', 'Playlists', 'Songs']) {
    const target = [...document.querySelectorAll('.search-categories button')].find((b) => b.textContent === name);
    target.click();
    await until(
      () =>
        target.getAttribute('aria-pressed') === 'true' &&
        document.querySelectorAll('.page .shelf').length === 1 &&
        find('.page .shelf').textContent.includes('Result ' + name.toLowerCase()),
      'category ' + name,
    );
  }
  await submit('Outage');
  await until(
    () =>
      find('.notice')?.textContent.includes('Some results couldn’t load') &&
      find('.recording-group .meta b')?.textContent === 'First',
    'partial search',
  );
  document.activeElement.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }),
  );
  await until(() => find('#quick-choices'), 'quick search');
  change('.modal [role=combobox]', 'Window');
  const combined = () =>
    Array.from(document.querySelectorAll('#quick-choices [role=option]')).find((el) =>
      el.textContent.includes('Search Void for'),
    );
  await until(combined, 'combined palette action');
  combined().click();
  await until(() => find('.recording-group summary')?.textContent === '2 other versions', 'two versions');
  const first = find('.recording-group');
  if (
    first.querySelector('.meta b').textContent !== 'Window' ||
    !first.querySelector('.meta small').textContent.includes('1995')
  )
    throw Error('Wrong preferred recording');
  first.querySelector('summary').click();
  await until(
    () =>
      first.querySelector('details').open &&
      first.textContent.includes('Window (Live)') &&
      first.textContent.includes('Window (Remix)'),
    'version labels',
  );
  checkLayout('.search-recordings');
  if (!find('.search-recordings').textContent.includes('B Side')) throw Error('Missing alternate recording');
  if (find('[aria-label="Music source"]') || /JioSaavn|YouTube|Sample - Topic/i.test(find('#main').innerText))
    throw Error('Source UI in combined results');
  label('Clear search').click();
  await click('Filters & mixes');
  change('.mix-prompt input', '90s Hindi romantic songs by Sample without remixes');
  await click('Fill filters');
  checkLayout('#mix-fields');
  await click('Build mix');
  await until(() => find('.mix-actions')?.textContent.includes('Play mix · 1'), 'single matching recording');
  if (find('.search-recordings').textContent.includes('Remix')) throw Error('Remix in filtered mix');
  await click('Save playlist');
  await until(() => label('Playlist name')?.value.includes('Sample'), 'mix save dialog');
  await click('Cancel');
  async function action(name) {
    const entry = () =>
      Array.from(document.querySelectorAll('.song-sheet .song-action')).find(
        (el) => el.querySelector('span')?.textContent === name,
      );
    await until(entry, name);
    entry().click();
  }
  async function controls() {
    label('More options for Window').click();
    await action('Recommendations');
    await until(
      () =>
        find('.song-sheet .song-action')?.textContent.includes('song in recommendations') ||
        find('.song-sheet .song-action')?.textContent.includes('Exclude song'),
      'controls',
    );
  }
  await controls();
  await click('Exclude song from recommendations');
  await controls();
  await action('Snooze Sample');
  if (!find('.recording-group')) throw Error('Exclusions must keep explicit search usable');
  await click('Home');
  if (find('.releases')) throw Error('Snoozed artist releases still visible');
  await click('Library');
  await click('Playlists');
  await until(() => find('.playlist-card b')?.textContent === 'Device test', 'personal playlist');
  find('.playlist-card b').click();
  await until(() => label('Playlist options'), 'playlist menu');
  label('Playlist options').click();
  await click('Exclude playlist from recommendations');
  await click('Cancel');
  await click('Settings');
  await until(() => find('.taste-settings summary')?.textContent.includes('(3)'), 'all controls persisted');
  find('.taste-settings summary').click();
  checkLayout('.taste-settings');
  for (const name of ['Unsnooze Sample', 'Allow playlist Device test', 'Allow song Window']) {
    await until(() => label(name), name);
    label(name).click();
  }
  await until(() => find('.taste-settings summary')?.textContent.includes('(0)'), 'exclusions removed');
  await click('Home');
  await until(() => label('Play First by Sample'), 'artist returns to releases');
  await click('Library');
}
