import { useMemo, useEffect, useRef, useState } from 'react';
import { Ic } from '../ui/icons';
import { getImg, decode } from '../domain/display';
import { API_BASE, fetchJson } from './api';
import { catalogList } from './catalog';
import { type Search } from './useSearch';
import { hintIndex, rankHints, type Hint } from './suggestions';
import { alternateSpelling } from './searchWords';

interface Props {
  search: Search;
  privateMode: boolean;
  online: boolean;
  commands(): void;
}

export function SearchBox({ search, privateMode, online, commands }: Props) {
  const { hints: local, searchQuery, searchRef, changeSearch, doSearch, searched } = search;
  const [editing, setEditing] = useState(false);
  const [selected, select] = useState(-1);
  const [remote, setRemote] = useState<{ term: string; hints: Hint[] }>();
  const menu = useRef<HTMLDivElement>(null);
  const term = searchQuery.trim();
  const show = editing && term.length >= 2;
  const hints = useMemo(
    () => (show ? rankHints(term, remote?.term === term ? [...remote.hints, ...local] : local) : []),
    [show, remote, term, local],
  );
  const open = hints.length > 0;
  const dismiss = () => {
    setEditing(false);
    select(-1);
  };
  useEffect(() => {
    dismiss();
  }, [searched]);
  useEffect(() => {
    if (!show || !online || privateMode || selected >= 0 || term.length < 3 || term.length > 100) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      const q = encodeURIComponent(alternateSpelling(term) || term);
      const lookup = async (type: string) =>
        catalogList(
          (await fetchJson(API_BASE + '/search/' + type + '?query=' + q + '&limit=6', 4000, request.signal)).data
            ?.results,
        ).slice(0, 6);
      const [songs, people] = await Promise.all([lookup('songs'), lookup('artists')]);
      if (!request.signal.aborted) {
        setRemote({ term, hints: hintIndex({ songs, people }) });
        select(-1);
      }
    }, 320);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [term, show, online, privateMode, selected]);
  useEffect(() => {
    if (open && selected >= 0) menu.current?.children[selected]?.scrollIntoView({ block: 'nearest' });
  }, [selected, open]);
  function submit(value: string) {
    dismiss();
    searchRef.current?.blur();
    void doSearch(value);
  }
  return (
    <form
      className="search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        submit(searchQuery);
      }}
    >
      <input
        ref={searchRef}
        aria-label="Search music"
        placeholder="Search for music"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? 'search-suggestions' : undefined}
        aria-activedescendant={open && hints[selected] ? 'hint-' + selected : undefined}
        value={searchQuery}
        enterKeyHint="search"
        onFocus={() => setEditing(true)}
        onBlur={dismiss}
        onChange={(e) => {
          select(-1);
          setEditing(true);
          changeSearch(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            dismiss();
            return;
          }
          if (!open) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            select(
              e.key === 'ArrowDown'
                ? (selected + 1) % hints.length
                : selected <= 0
                  ? hints.length - 1
                  : selected - 1,
            );
          } else if (e.key === 'Enter' && hints[selected]) {
            e.preventDefault();
            submit(hints[selected].title);
          }
        }}
      />
      {searchQuery && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            changeSearch('');
            searchRef.current?.focus();
          }}
        >
          <Ic.x s={17} />
        </button>
      )}
      <button
        type="button"
        className="open-commands"
        aria-label="Quick commands"
        aria-keyshortcuts="Control+k Meta+k"
        onClick={commands}
      >
        Ctrl K
      </button>
      <button type="submit" className="submit-search" aria-label="Submit search">
        <Ic.search s={20} />
      </button>
      {open && (
        <div role="listbox" aria-label="Search suggestions" ref={menu} id="search-suggestions">
          {hints.map((hint, i) => (
            <div
              role="option"
              id={'hint-' + i}
              key={hint.key}
              aria-selected={selected === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => submit(hint.title)}
            >
              {hint.image ? (
                <img src={getImg(hint.image)} alt="" className={hint.kind === 'Artist' ? 'round' : ''} />
              ) : (
                <span className="hint-cover">
                  {hint.kind === 'Artist' ? <Ic.user /> : hint.kind === 'Recent' ? <Ic.history /> : <Ic.music />}
                </span>
              )}
              <span className="hint-text">
                <b>{decode(hint.title)}</b>
                <small>
                  {hint.kind}
                  {hint.by && ' · ' + decode(hint.by)}
                </small>
              </span>
              <Ic.search s={16} />
            </div>
          ))}
        </div>
      )}
    </form>
  );
}
