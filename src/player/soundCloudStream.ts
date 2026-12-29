// Never persist the expiring playlist URL in the queue or the account.
export async function attachStream(
  element: HTMLAudioElement,
  url: string,
  signal: AbortSignal,
  failed: () => void,
  load = () => import('hls.js/light'),
) {
  if (signal.aborted) return;
  if (element.canPlayType('application/vnd.apple.mpegurl')) {
    element.src = url;
    signal.addEventListener(
      'abort',
      () => {
        element.pause();
        element.removeAttribute('src');
        element.load();
      },
      { once: true },
    );
    return;
  }
  const { default: Hls } = await load();
  if (signal.aborted) return;
  if (!Hls.isSupported()) throw new Error('HLS unavailable');
  const hls = new Hls();
  signal.addEventListener('abort', () => hls.destroy(), { once: true });
  hls.on(Hls.Events.ERROR, (_event, error) => {
    if (error.fatal && !signal.aborted) failed();
  });
  hls.loadSource(url);
  hls.attachMedia(element);
}
