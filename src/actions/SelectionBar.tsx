import type { Player } from '../player/usePlayer';
import type { CollectionActions } from '../library/useCollectionActions';
import { Ic } from '../ui/icons';
import { useActions } from './useSongActions';

export function SelectionBar({ player, collection }: { player: Player; collection: CollectionActions }) {
  const { selected, setSelected } = useActions();
  const clear = () => setSelected([]);
  if (!selected.length) return null;
  return (
    <section className="selection-bar" aria-label="Selected songs">
      <b role="status">{selected.length} selected</b>
      <button
        className="chip"
        onClick={() => {
          player.playSong(selected, 0);
          clear();
        }}
      >
        Play
      </button>
      <button
        className="chip"
        onClick={() => {
          player.enqueue(selected, true);
          clear();
        }}
      >
        Play next
      </button>
      <button
        className="chip"
        onClick={() => {
          player.enqueue(selected);
          clear();
        }}
      >
        Queue
      </button>
      <button
        className="chip"
        onClick={() => {
          collection.setSongsToAdd(selected);
          clear();
        }}
      >
        Add to playlist
      </button>
      <button className="chip" aria-label="Clear selection" onClick={clear}>
        <Ic.x s={17} />
      </button>
    </section>
  );
}
