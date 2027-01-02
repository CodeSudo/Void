import { change, songs } from './features.js';
import { saveTestPlays } from './cloud.js';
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
}
