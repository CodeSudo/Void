import { Ic } from '../ui/icons';
import type { Selection } from './useSelection';
import { createCards, skeleton } from './Cards';

interface Props {
  selection: Selection;
  back: () => void;
}
export function MoodPage({ selection, back }: Props) {
  const { selectedItem, loading, moodPlaylists, handleCardClick } = selection;
  const { card } = createCards(handleCardClick);
  if (!selectedItem) return null;

  return (
    <>
      <button className="back" onClick={back}>
        <Ic.back s={18} />
        Back
      </button>
      <header className="mood-head" style={{ '--c': selectedItem.color }}>
        <h1 className="h1">{selectedItem.name}</h1>
        <p>Playlists picked for this mood.</p>
      </header>
      {loading ? (
        skeleton()
      ) : selection.failed ? (
        <div role="alert" className="empty">
          <p>Couldn’t load these playlists.</p>
          <button className="btn" onClick={selection.retry}>
            Try again
          </button>
        </div>
      ) : (
        <div className="grid">{moodPlaylists.map((p) => card(p, 'playlist'))}</div>
      )}
    </>
  );
}
