import { songCard } from '../../src/social/cardArt.ts';
import { change } from './features.js';
const find = (s) => document.querySelector(s);
export async function checkCardFile(name, until) {
  await until(() => find('.music-print .pri:enabled'), 'card export ready');
  // Exercise the Save button and decode the actual PNG without touching a user's downloads.
  const link = HTMLAnchorElement.prototype.click;
  let url;
  try {
    HTMLAnchorElement.prototype.click = function () {
      if (this.download === name) url = this.href;
    };
    find('.music-print .pri').click();
  } finally {
    HTMLAnchorElement.prototype.click = link;
  }
  if (!url?.startsWith('blob:')) throw Error('Missing ' + name);
  const file = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url);
    xhr.responseType = 'blob';
    xhr.onload = () => resolve(xhr.response);
    xhr.onerror = () => reject(Error('Could not read ' + name));
    xhr.send();
  });
  const bitmap = await createImageBitmap(file);
  try {
    if (file.type !== 'image/png' || bitmap.width !== 1080 || bitmap.height !== 1350)
      throw Error('Invalid card output');
  } finally {
    bitmap.close();
  }
}
export async function checkFriends({ until, checkLayout, click }) {
  if (songCard({ name: 'A &amp; B' }).title !== 'A & B') throw Error('Encoded title in music card');
  await click('Friends');
  await click('Create profile');
  await until(() => find('.profile-edit'), 'editor');
  checkLayout('.profile-edit');
  change('.profile-edit input:not([type])', 'Sample_1');
  change('.profile-edit textarea', 'My bio');
  find('.profile-lists input').click();
  if (find('.activity-opt input').checked) throw Error('Activity should start private');
  await click('Publish profile');
  await until(() => find('.my-profile h3')?.textContent === '@sample_1', 'published username');
  await click('Share profile');
  await until(() => find('.my-profile input')?.value.endsWith('#/profile/sample_1'), 'profile link');
  change('.friend-lookup input', '@nova');
  find('.friend-lookup button').click();
  await until(() => find('.blend-card'), 'blend');
  checkLayout('.friends');
  checkLayout('.blend-card');
  await click('Follow');
  await until(() => find('.live-pick')?.textContent.includes('Test recording'), 'activity');
  await click('Open Blend');
  await until(() => document.querySelectorAll('.detail .row').length === 2, 'shared and unique recordings');
  await click('Back');
  await until(() => find('.friend-detail'), 'friend return');
  await click('Unfollow');
  await until(() => !find('.live-pick'), 'activity hidden');
  await click('Following');
  if (!find('.friends h3')) throw Error('Missing friends page');
  await click('Edit profile');
  find('.activity-opt input').click();
  await click('Publish profile');
  await click('Turn off activity');
  await until(() => find('.my-profile')?.textContent.includes('Activity off'), 'disabled live activity');
  await click('Edit profile');
  await click('Unpublish profile');
  await click('Unpublish');
  await until(() => find('.my-profile')?.textContent.includes('Private until you publish'), 'unpublish');
}
