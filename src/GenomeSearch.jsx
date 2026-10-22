import React from 'react';
import {Search,Loader2} from 'lucide-react';
import {searchSuggestionSource} from '../shared/search-suggestion-source.js';

export default function GenomeSearch({value,matches,suggestionIndex,searching,outcome,onSubmit,onKeyDown,onCompositionStart,onCompositionEnd,onBlur,onChange,onNavigate,decode}) {
  return <form className="search-form" onSubmit={onSubmit}>
    <Search size={17} />
    <input
      aria-label="Search genome"
      role="combobox" aria-expanded={matches.length>0} aria-controls="genome-suggestions" aria-autocomplete="list"
      aria-activedescendant={suggestionIndex>=0?`genome-suggestion-${suggestionIndex}`:undefined}
      onKeyDown={onKeyDown}
      placeholder="Search a gene, chromosome or location…"
      value={value}
      onCompositionStart={onCompositionStart}
      onCompositionEnd={onCompositionEnd}
      onBlur={onBlur}
      onChange={onChange}
    />
    <button aria-label="Search" disabled={searching}>
      {searching ? <Loader2 size={14} className="spin" /> : <span className="keycap">↵</span>}
    </button>
    {outcome&&outcome.status!=='ready'&&<p className="search-status" role="status" aria-live="polite">
      {outcome.status==='pending'?`Searching for “${outcome.query}” in ${outcome.assembly}…`:outcome.status==='invalid'?`Invalid coordinates “${outcome.query}” in ${outcome.assembly}. Use displayed 1-based inclusive coordinates${Number.isSafeInteger(outcome.size)&&outcome.size>0?` within ${outcome.chrom}:1–${outcome.size.toLocaleString()}`:''}, with start at least 1 and no greater than end.`:outcome.status==='failed'?`Search unavailable for “${outcome.query}” in ${outcome.assembly}: ${outcome.error}. Use Search to try again.`:`No matches for “${outcome.query}” in ${outcome.assembly}. This search result does not establish biological absence.`}
    </p>}
    {matches.length > 0 && (
      <div className="search-results" id="genome-suggestions" role="listbox">
        {matches.map((m, i) => (
          <button type="button" key={i} id={`genome-suggestion-${i}`} role="option" aria-selected={suggestionIndex===i} onClick={() => onNavigate(m)}>
            <strong>{decode(m.name)}</strong>
            <small>
              {m.chrom}:{(m.start + 1).toLocaleString()}–
              {m.end.toLocaleString()}
            </small>
            <span>{decode(m.description)}</span>
            <small>Source: {decode(searchSuggestionSource(m))}</small>
          </button>
        ))}
      </div>
    )}
  </form>;
}
