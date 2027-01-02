// The synthetic catalog only exposes local, silent PCM data to Chrome's decoder.
export function silence(seconds) {
  const length = seconds * 8000;
  // Empty PCM frames for the native audio decoder, with no music or catalog content.
  const data = new Uint8Array(44 + length),
    view = new DataView(data.buffer);
  const tag = (i, t) => data.set(new TextEncoder().encode(t), i);
  tag(0, 'RIFF');
  tag(8, 'WAVEfmt ');
  tag(36, 'data');
  for (const [i, v] of [
    [4, 36 + length],
    [16, 16],
    [24, 8000],
    [28, 8000],
    [40, length],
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

  return data;
}
const made = [];
window.Audio = new Proxy(window.Audio, {
  construct(target, args) {
    const audio = new target(...args);
    made.push(audio);
    return audio;
  },
});
const year = new Date().getFullYear();
export const songs = ['First', 'Second'].map((name, i) => ({
  id: 'r' + i,
  name,
  year,
  language: 'Hindi',
  primaryArtists: 'Sample',
  source: 'saavn',
  duration: 6,
  downloadUrl: [{ url: URL.createObjectURL(new Blob([silence(6)], { type: 'audio/wav' })) }],
}));
const lower = URL.createObjectURL(new Blob([silence(6)], { type: 'audio/wav' }));
songs[0].downloadUrl[0].quality = '320kbps';
songs[0].downloadUrl.push({ quality: '160kbps', url: lower });
export async function fixtures(url, init) {
  if (url === '/api/lyric-search') {
    const term = JSON.parse(init.body).phrase;
    if (init.headers.Authorization !== 'Bearer fixture-token') return new Response('', { status: 401 });
    return Response.json(
      term === 'Fictional words'
        ? { available: true, tracks: [{ name: 'Window', artist: 'Sample' }] }
        : { available: false },
    );
  }
  const path = String(url);
  if (path.includes('/search/artists?query=Nova'))
    return Response.json({
      data: {
        results: [
          { id: 'a', name: 'Nova Artist', image: 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=' },
        ],
      },
    });
  if (path.includes('/search/') && path.includes('query=kumar%20sanu')) {
    const kind = path.split('/search/')[1].split('?')[0];
    return Response.json({ data: { results: [{ ...songs[0], name: 'Result ' + kind, id: 'kumar-' + kind }] } });
  }
  if (path.includes('/search/songs?') && path.includes('&limit=30'))
    return Response.json({
      data: {
        results: Array.from({ length: 35 }, (_, i) => ({ ...songs[0], name: 'Discovery ' + i, id: 'new-' + i })),
      },
    });
  if (path.includes('/songs?id=window'))
    return Response.json({ data: [{ ...songs[0], id: 'window', name: 'Window' }] });
  if (path.includes('/songs?id=r0')) return Response.json({ data: [songs[0]] });
  if (
    path.includes('/search/playlists?query=Hindi%20Daily') ||
    path.includes('/search/playlists?query=Tamil%20Weekly')
  )
    return Response.json({
      data: {
        results: [{ id: 'chart', name: path.includes('Hindi') ? 'Hindi Daily Top 10' : 'Tamil Weekly Top 10' }],
      },
    });
  if (path.includes('/playlists?id=chart')) return Response.json({ success: true, data: { songs } });
  if (path.includes('/search/songs?query=Window') || path.includes('/search/songs?query=Sample%20Romantic')) {
    const first = { ...songs[0], id: 'window', name: 'Window', year: '1995' };
    return Response.json({
      data: { results: [first, { ...first, name: 'Window (Remix)', id: 'remix' }, { ...songs[1], year: '2000' }] },
    });
  }
  if (
    path.includes('fixture.invalid/api/stream?query=Window') ||
    path.includes('fixture.invalid/api/stream?query=Sample%20Romantic')
  )
    return Response.json([
      { videoId: 'yt-live', name: 'Window (Live)', channelName: 'Sample - Topic', duration: 6 },
      { videoId: 'yt-only', name: 'B Side', channelName: 'Sample - Topic', duration: 6 },
      { videoId: 'yt-mirror', name: 'Window (Official Audio)', channelName: 'Sample - Topic', duration: 6 },
    ]);
  if (path.includes('/search/songs?query=Outage')) return Response.json({ data: { results: [songs[0]] } });

  if (String(url).includes('lrclib.net/'))
    return Response.json([
      {
        duration: 6,
        syncedLyrics: '[00:00]Test line one\n[00:01]Test line two\n[00:03]Test line three\n[00:05]Test line four',
      },
    ]);
  if (String(url).includes('fixture.invalid/api/stream?query=Backup'))
    return Response.json([{ videoId: 'yt-fix', name: 'Backup', channelName: 'Sample', duration: 6 }]);
  if (String(url).includes('/search/songs?query=Missing'))
    return Response.json({ data: { results: [{ ...songs[1], id: 'fixed', name: 'Missing' }] } });
  if (String(url).includes('/artists?id=artist&sortBy=latest'))
    return Response.json({
      data: {
        topSongs: songs,
        singles: [songs[0], { id: 'sample-single', type: 'album', name: 'Test single', year }],
      },
    });
  if (String(url).includes('/albums?id=sample-single'))
    return Response.json({ success: true, data: { songs: [songs[0]] } });
  if (String(url).includes('/search/songs?query=tamil'))
    return Response.json({ data: { results: [songs[0], { ...songs[1], language: 'tamil' }] } });
  return Response.json({ data: { results: [] }, ads: [] });
}
export function change(selector, value) {
  const el = document.querySelector(selector);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
}
const byLabel = (label) => document.querySelector('[aria-label="' + label + '"]');
export async function checkPersonalization({ until, checkLayout, click, actions, setOnline }) {
  await until(() => byLabel('Play First by Sample'), 'new releases');
  checkLayout('.jump-back');
  if (!byLabel('Play Test recording')) throw Error('Missing listening shortcut');
  const rail = document.querySelector('.releases .scroller');
  if (rail.scrollWidth > rail.clientWidth + 10) {
    const next = byLabel('Next items in New from artists you follow');
    await until(() => byLabel('Next items in New from artists you follow'), 'shelf navigation');
    (next || byLabel('Next items in New from artists you follow')).click();
    await until(() => rail.scrollLeft > 15, 'shelf forward');
    byLabel('Previous items in New from artists you follow').click();
    await until(() => rail.scrollLeft < 6, 'shelf back');
  }
  if (document.querySelectorAll('.releases .card').length !== 3) throw Error('Release count');
  window.fetch = (url, options) =>
    String(url).includes('/albums?id=sample-single')
      ? Promise.resolve(new Response('', { status: 503 }))
      : fixtures(url, options);
  byLabel('Open album Test single by Sample').click();
  await until(() => document.querySelector('.detail [role=alert] button'), 'album outage');
  window.fetch = fixtures;
  await click('Try again');
  await until(
    () =>
      document.querySelector('.detail h1')?.textContent === 'Test single' &&
      document.querySelector('.row .meta b')?.textContent === 'First',
    'single album details',
  );
  await click('Save album');
  await until(() => document.querySelector('.detail .acts [aria-pressed=true]'), 'saved album');
  await click('Library');
  await click('Albums');
  await until(() => document.querySelector('.lib .card b')?.textContent === 'Test single', 'album in library');
  document.querySelector('.lib .card').click();
  await until(() => document.querySelector('.detail .row .meta b')?.textContent === 'First', 'reopened album');
  await click('Home');
  await click('Customize Home');
  checkLayout('.home-editor');
  byLabel('Move Jump back in up').click();
  await until(() => byLabel('Move Jump back in up').disabled, 'section order');
  const mood = [...document.querySelectorAll('.home-editor label')].find((el) => el.textContent === 'Mood mixes');
  mood.click();
  await click('Done');
  change('[aria-label="Mix language"]', 'tamil');
  await click('Chill');
  await until(() => byLabel('Play Tamil Chill mix'), 'localized mood mix');
  if (!document.querySelector('.mood-result').textContent.includes('1 song ·'))
    throw Error('Language leaked into mix');
  checkLayout('.mood-builder');
  await click('Playlists');
  await click('New folder');
  change('[aria-label="Folder name"]', 'Commute');
  await click('Create folder');
  const id = document.querySelector('.folder-select')?.options[1]?.value;
  if (!id) throw Error('No folder');
  change('.folder-select', id);
  await click('Commute · 1');
  change('[aria-label="Organize playlists"]', 'decade');
  await click('Unknown · 1');
  checkLayout('.folder-bar');
  change('[aria-label="Organize playlists"]', 'manual');
  await click('Recaps');
  await until(() => byLabel('Recap period'), 'recaps');
  change('[aria-label="Recap period"]', '0');
  await until(() => document.querySelectorAll('.day-grid .played').length === 2, 'month activity');
  checkLayout('.year-review');
  await click('Home');
  await until(() => document.querySelector('.mood-builder'), 'saved Home sections');

  const stream = (i) => made.find((el) => !el.ended && el.getAttribute('src') === songs[i].downloadUrl[0].url);
  const start = async () => {
    await until(() => byLabel('Play First by Sample'), 'first song');
    byLabel('Play First by Sample').click();
    await until(() => stream(0)?.currentTime > 0 && stream(1)?.readyState >= 3, 'preloaded next track');
  };
  await start();
  const first = stream(0);
  first.currentTime = 2.2;
  first.pause();
  await until(
    () =>
      document.querySelector('.dock [aria-label="Play"]') &&
      JSON.parse(localStorage.getItem('void_resume_sample'))?.position >= 2,
    'native pause and saved position',
  );
  first.dispatchEvent(new Event('error'));
  await until(() => document.querySelector('.dock .err'), 'failed track');
  document.querySelector('.dock-track').click();
  await until(() => document.querySelector('.np.open .np-err button'), 'retry action');
  document.querySelector('.np.open .np-err button').click();
  await until(() => !first.paused && first.currentTime >= 2 && first.currentTime < 4, 'retry retained position');
  first.dispatchEvent(new Event('error'));
  await until(
    () => document.querySelector('.np.open .np-err')?.textContent.includes('Try 160kbps'),
    'same-track fallback',
  );
  await click('Try 160kbps');
  await until(
    () => !first.paused && first.src === lower && first.currentTime >= 2 && first.currentTime < 5,
    'bitrate retry kept position',
  );
  if (localStorage.getItem('void_quality') === '160kbps') throw Error('Retry changed saved quality');
  byLabel('Close now playing').click();
  const prepared = stream(1);
  first.currentTime = 5.8;
  await until(
    () => prepared.currentTime > 0 && !prepared.paused && navigator.mediaSession.metadata?.title === 'Second',
    'gapless element promotion',
  );
  actions.get('pause')();
  await start();
  setOnline(false);
  await until(() => document.querySelector('.offline'), 'offline while playing');
  stream(0).currentTime = 5.8;
  await until(() => {
    const saved = JSON.parse(localStorage.getItem('void_resume_sample'));
    return saved?.qIndex === 1 && saved.position === 0 && document.querySelector('.dock [aria-label="Play"]');
  }, 'next song queued and paused offline');
  setOnline(true);
  await until(() => !document.querySelector('.offline') && byLabel('Play First by Sample'), 'reconnected');
  if (made.some((el) => !el.paused)) throw Error('Unrequested playback after reconnect');
  actions.get('play')();
  await until(() => stream(1)?.currentTime > 0 && !stream(1).paused, 'play queued song on request');
  actions.get('pause')();
  byLabel('Settings and account').click();
  await until(() => byLabel('Find a setting'), 'settings finder');
  checkLayout('.settings-finder');
  change('[aria-label="Find a setting"]', 'crossfade');
  await until(() => byLabel('Gapless playback') && !document.querySelector('.offline-settings'), 'sound filter');
  change('[aria-label="Find a setting"]', 'nothingmatches');
  await until(() => !byLabel('Gapless playback'), 'empty settings search');
  await click('Show all');
  await click('Playback');
  await until(
    () => byLabel('Gapless playback') && !document.querySelector('.offline-settings'),
    'transition settings',
  );
  byLabel('Gapless playback').click();
  change('#fade-seconds', '2');
  await until(() => document.querySelector('.fade-setting output')?.textContent === '2 s', 'fade setting');
  await click('Home');
  await start();
  const outgoing = stream(0),
    incoming = stream(1);
  outgoing.currentTime = 4.35;
  await until(
    () =>
      incoming.volume > 0 && incoming.volume < 1 && outgoing.volume < 1 && !incoming.paused && !outgoing.paused,
    'crossfade overlap',
  );
  actions.get('pause')();
  await until(() => outgoing.paused && incoming.paused && incoming.volume === 1, 'interrupted blend cleanup');
}
