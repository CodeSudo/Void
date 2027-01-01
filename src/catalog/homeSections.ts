import type { CatalogItem } from '../domain/music';
import type { Shelf } from './api';

const key = (item: CatalogItem) => [item.source || 'saavn', item.type || 'song', String(item.id)].join(':');

// A promoted song or album should not be the first tile again in every row.
export function distinctSections(sections: Shelf[], featured?: CatalogItem) {
  const seen = new Set(featured ? [key(featured)] : []);
  return sections.flatMap((section) => {
    const items = section.items.filter((item) => {
      const id = key(item);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    return items.length ? [{ ...section, items }] : [];
  });
}
