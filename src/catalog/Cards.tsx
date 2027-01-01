import { ShelfRail } from '../ui/ShelfRail';
import { type CatalogItem } from '../domain/music';
import { getName, getImg } from '../domain/display';
import type { Selection } from './useSelection';

export const badgeFor = (title: string) =>
  /trending/i.test(title)
    ? { text: 'Trending', cls: 's-lav' }
    : /\bnew\b/i.test(title)
      ? { text: 'New', cls: 's-yellow' }
      : null;

const subOf = (it: CatalogItem, t: string) =>
  t === 'artist' ? 'Artist' : t === 'album' ? it.year || 'Album' : it.language || 'Playlist';

export const skeleton = (n = 6) => (
  <div className="scroller">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="card">
        <div className="cover sk" />
        <div className="sk-line sk" />
      </div>
    ))}
  </div>
);

export function createCards(handleCardClick: Selection['handleCardClick']) {
  const card = (it: CatalogItem, type: string, badge?: ReturnType<typeof badgeFor> | false) => (
    <button
      key={it.id}
      className={`card${type === 'artist' ? ' artist' : ''}`}
      onClick={() => handleCardClick(it, type)}
    >
      {badge && <span className={`sticker ${badge.cls}`}>{badge.text}</span>}
      <span className={`cover${type === 'artist' ? ' round' : ''}`}>
        <img src={getImg(it.image)} alt="" loading="lazy" />
      </span>
      <b>{getName(it)}</b>
      <small>{subOf(it, type)}</small>
    </button>
  );

  const shelf = (title: string, items: CatalogItem[], type: string) =>
    items?.length > 0 && (
      <section className="shelf" key={title}>
        <h2>{title}</h2>
        <ShelfRail title={title}>{items.map((it, i) => card(it, type, i === 0 && badgeFor(title)))}</ShelfRail>
      </section>
    );

  return { card, shelf };
}
