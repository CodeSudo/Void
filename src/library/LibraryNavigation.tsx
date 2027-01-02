import { useState } from 'react';
import { Ic, type IconName } from '../ui/icons';
import Modal from '../ui/Modal';
import type { CollectionActions } from './useCollectionActions';

type Section = CollectionActions['libTab'];
const sections = {
  playlists: ['Playlists', 'library'],
  liked: ['Liked songs', 'heart'],
  made: ['Made for you', 'radio'],
  friends: ['Friends', 'user'],
  recent: ['History', 'history'],
  device: ['On this device', 'download'],
  albums: ['Albums', 'disc'],
  artists: ['Artists', 'user'],
  pinned: ['Pinned', 'pin'],
  smart: ['Smart playlists', 'tune'],
  recap: ['Recaps', 'star'],
  stats: ['Stats', 'chart'],
  hidden: ['Hidden', 'eyeOff'],
  deleted: ['Recently deleted', 'trash'],
} as const satisfies Record<Section, readonly [string, IconName]>;
const keys = Object.keys(sections) as Section[];
const primary = keys.slice(0, 2);

export function LibraryNavigation({ current, select }: { current: Section; select(key: Section): void }) {
  const [open, setOpen] = useState(false);
  const moreActive = !primary.includes(current);
  function item(key: Section) {
    const [label, icon] = sections[key];
    const Icon = Ic[icon];
    return (
      <button
        type="button"
        key={key}
        aria-pressed={current === key}
        onClick={() => {
          setOpen(false);
          select(key);
        }}
      >
        <Icon s={18} />
        {label}
      </button>
    );
  }
  return (
    <>
      <nav className="library-sidebar" aria-label="Library sections">
        {keys.map(item)}
      </nav>
      <div className="library-picker" role="group" aria-label="Library sections">
        {primary.map(item)}
        <button
          className="browse-library"
          aria-label={(moreActive ? sections[current][0] : 'More') + ', browse library sections'}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-pressed={moreActive}
          onClick={() => setOpen(true)}
        >
          <span>{moreActive ? sections[current][0] : 'More'}</span>
          <Ic.down s={16} />
        </button>
      </div>
      {open && (
        <Modal titleId="library-choices" onClose={() => setOpen(false)}>
          <div className="choice-heading">
            <h2 id="library-choices">Your library</h2>
            <button aria-label="Close library sections" onClick={() => setOpen(false)}>
              <Ic.x />
            </button>
          </div>
          <div className="library-options">{keys.map(item)}</div>
        </Modal>
      )}
    </>
  );
}
