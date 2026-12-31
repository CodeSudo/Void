import toast from 'react-hot-toast';
import { songHash } from '../domain/invites';
import type { Track } from '../domain/music';
import { getDesc, getName } from '../domain/display';
import { Ic } from '../ui/icons';

export function ShareLink({ title, url }: { title: string; url: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.error('Select the link and copy it manually.');
    }
  };
  const share = async () => {
    try {
      await navigator.share({ title, text: title, url });
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError'))
        toast.error('Couldn’t share. Try copying the link.');
    }
  };
  return (
    <div className="share-song">
      <input aria-label="Share link" value={url} readOnly onFocus={(e) => e.target.select()} />
      <div className="acts">
        <button className="btn pri" onClick={copy}>
          Copy link
        </button>
        {typeof navigator.share === 'function' && (
          <button className="btn" onClick={share}>
            <Ic.share s={16} />
            Share via…
          </button>
        )}
      </div>
    </div>
  );
}
export function ShareSong({ song }: { song: Track }) {
  return (
    <>
      <p className="sub">Opens the song in Void after sign-in. Availability depends on the original provider.</p>
      <ShareLink
        title={[getName(song), getDesc(song)].filter(Boolean).join(' · ')}
        url={location.origin + location.pathname + songHash(song)}
      />
    </>
  );
}
