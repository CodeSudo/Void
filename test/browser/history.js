import { checkCardFile } from './friends.js';
import { change, songs } from './features.js';
import { saveTestPlays, recordedPlays } from './cloud.js';
import { dateValue, historyDay } from '../../src/library/playHistory.ts';
const find = (s) => document.querySelector(s);
export function seedHistory() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = 0; i < 48; i++) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    const at = date.getTime();
    const sample = { ...songs[0], id: 'recording-' + i, name: 'Track ' + i };
    const song =
      i === 0 || i === 1
        ? { ...sample, id: 'repeat', name: 'Daybreak' }
        : i === 47
          ? { ...sample, id: 'old', name: 'After hours' }
          : sample;
    for (let j = 0; j < (i === 0 ? 3 : i === 47 ? 2 : 1); j++) {
      saveTestPlays('fixture' + i, {
        day: historyDay(at + j),
        plays: { ['record' + i + '_' + j]: JSON.stringify({ at: at + j, song }) },
      });
    }
  }
}
export async function checkHistory({ click, until, checkLayout }) {
  seedHistory();
  await click('History');
  const term = '[aria-label="Search listening history"]';
  await until(() => find('[aria-label="Listening history range"]'), 'paged history');
  checkLayout('.listen-history');
  change(term, 'After hours');
  const count = () => document.querySelectorAll('.history-entry').length;
  await until(() => count() === 2, 'archive search');
  change('[aria-label="History dates"]', '30');
  await until(() => !count(), 'recent window');
  change('[aria-label="History dates"]', 'custom');
  await until(() => find('.history-dates input'), 'custom range');
  change('.history-dates input', dateValue(Date.now()));
  change(term, 'Daybreak');
  await until(() => count() === 3, 'same day repeat plays');
  checkLayout('.history-dates');
  find('[aria-label="Remove Daybreak from history"]').click();
  await click('Remove play');
  await until(() => count() === 2, 'removed one play');
  change('[aria-label="History dates"]', 'all');
  await until(() => count() === 3, 'preserved older play');
  await click('Made for you');
  const named = (name) => find('[aria-label="' + name + '"]');
  await until(() => find('.taste-badge') && named('Open On Repeat'), 'listening badges');
  checkLayout('.made-for-you');
  checkLayout('.badge-shelf');
  for (const period of ['Morning', 'Afternoon', 'Evening']) {
    await click(period);
    await until(() => named('Open ' + period + ' Daylist'), 'daylist ' + period);
  }
  named('Open Rediscover').click();
  await until(() => find('.detail .row b')?.textContent === 'After hours', 'older favorite');
  await click('Back');
  await until(() => named('Open On Repeat'), 'made for you return');
  named('Open On Repeat').click();
  await until(() => find('.detail [aria-label="More options for Daybreak"]'), 'repeat ranking');
  find('.detail [aria-label="More options for Daybreak"]').click();
  await click('Why this song?');
  await until(() => find('.why-pick p')?.textContent.includes('3 times'), 'why this pick');
  checkLayout('.why-pick');
  await click('More discoveries');
  await until(() => localStorage.getItem('void_taste_sample') === '"explore"', 'saved taste');
  named('Close song menu').click();
  await click('Settings');
  await until(
    () => find('.taste-steps [aria-pressed=true]')?.textContent === 'More discoveries',
    'taste in settings',
  );
  await click('Balanced');
  await click('Library');
  await click('Recaps');
  await until(() => find('.recap-listen'), 'yearly actions');
  await click('Share stats card');
  await until(
    () => find('.music-print canvas')?.height === 1350 && find('.music-print .pri:enabled'),
    'stats card preview',
  );
  checkLayout('.music-print');
  await checkCardFile('void-listening.png', until);
  named('Close card').click();
  await click('View playlist');
  await until(() => find('.detail .row b')?.textContent === 'Daybreak', 'ranked yearly playlist');
  await click('Back');
  await until(() => named('Recap period'), 'return to recaps');
  change('[aria-label="Recap period"]', '0');
  await until(() => find('.day-grid'), 'monthly recap');
  await click('Play recap');
  await until(
    () => find('.dock .meta b')?.textContent === 'Daybreak' && find('.dock [aria-label="Pause"]'),
    'playing monthly recap',
  );
  find('.dock [aria-label="Pause"]').click();
  await until(() => find('.dock [aria-label="Play"]'), 'pause recap');
  await click('History');
  await until(() => find(term), 'reopen history');
  change(term, 'Daybreak');
  await until(() => count() === 4, 'recorded playback');
  find('.dock [aria-label="Play"]').click();
  await until(() => find('.dock [aria-label="Pause"]'), 'resume recap');
  find('.dock [aria-label="Pause"]').click();
  await until(() => find('.dock [aria-label="Play"]'), 'paused again');
  if (count() !== 4) throw Error('Resuming duplicated a play');
  const before = recordedPlays();
  await click('Settings');
  named('Private session').click();
  await until(() => find('.session-bar') && named('Play First by Sample'), 'private session');
  named('Play First by Sample').click();
  await until(() => find('.dock [aria-label="Pause"]'), 'private playback');
  await click('End session');
  await click('Library');
  if (recordedPlays() !== before) throw Error('Private playback changed listening history');
}
