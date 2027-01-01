import { useState } from 'react';
import type { Search } from './useSearch';
import { LANGS } from './languages';
import { blankFilters, decades, moods, noRemix, parsePrompt, type MixFilters } from './mixFilters';
import { versionLabels } from './versions';

const inputs = [
  ['singer', 'Singer or artist'],
  ['composer', 'Composer'],
  ['movie', 'Movie or album'],
] as const;
const choices = [
  ['language', 'Language', LANGS],
  ['decade', 'Decade', decades],
  ['mood', 'Mood', Object.keys(moods)],
  ['version', 'Version', [...versionLabels, noRemix]],
] as const;

export function FilterBuilder({ search }: { search: Search }) {
  const { searchQuery, doSearch, source, filters } = search;
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState(filters || blankFilters);
  const [prompt, setPrompt] = useState('');
  const [feedback, setFeedback] = useState('');
  function change(field: keyof MixFilters, value: string) {
    setDraft((prev) => ({ ...prev, [field]: value }));
    setFeedback('');
  }
  function interpret() {
    const parsed = parsePrompt(prompt);
    if (!Object.values(parsed).some(Boolean)) {
      setFeedback('Try a language, decade or mood, or write “by” before a singer’s name.');
      return;
    }
    setDraft(parsed);
    setFeedback('Review the filters below, then build your mix.');
  }
  function apply() {
    const clean = {
      ...draft,
      movie: draft.movie.trim(),
      singer: draft.singer.trim(),
      composer: draft.composer.trim(),
    };
    if (!Object.values(clean).some(Boolean) && !searchQuery.trim()) {
      setFeedback('Choose a filter or use Fill filters above.');
      return;
    }
    setExpanded(false);
    void doSearch(searchQuery, source, Object.values(clean).some(Boolean) ? clean : undefined);
  }
  function clear() {
    setDraft(blankFilters);
    setPrompt('');
    setFeedback('');
    if (filters) void doSearch(searchQuery, source);
  }
  return (
    <div className="filter-builder">
      <div className="filter-heading">
        <button
          className="link-btn"
          aria-controls="mix-fields"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Close filters' : filters ? 'Edit filters' : 'Filters & mixes'}
        </button>
        {filters && (
          <button className="link-btn" onClick={clear}>
            Clear filters
          </button>
        )}
      </div>
      <div id="mix-fields" hidden={!expanded}>
        <form
          className="mix-prompt"
          onSubmit={(e) => {
            e.preventDefault();
            interpret();
          }}
        >
          <label>
            Describe a mix
            <input
              maxLength={200}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                setFeedback('');
              }}
              placeholder="90s Hindi romantic songs by Kumar Sanu without remixes"
            />
          </label>
          <button className="btn" disabled={!prompt.trim()}>
            Fill filters
          </button>
        </form>
        {feedback && (
          <p role="status" className="hint">
            {feedback}
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <div className="filter-grid">
            {inputs.map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  value={draft[key]}
                  onChange={(e) => change(key, e.target.value)}
                  maxLength={80}
                  placeholder="Any"
                />
              </label>
            ))}
            {choices.map(([key, label, values]) => (
              <label key={key}>
                {label}
                <select value={draft[key]} onChange={(e) => change(key, e.target.value)}>
                  <option value="">Any</option>
                  {values.map((v) => (
                    <option value={v} key={v}>
                      {key === 'decade' ? v + 's' : v === noRemix ? 'No remixes' : v[0].toUpperCase() + v.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <p className="hint">
            {searchQuery.trim() && <>Refining “{searchQuery.trim()}”. </>}Mood guides the search. Other filters
            need matching titles or credits, which videos often lack.
          </p>
          <div className="acts">
            <button className="btn pri">Build mix</button>
            <button type="button" className="btn" onClick={clear}>
              Reset
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
