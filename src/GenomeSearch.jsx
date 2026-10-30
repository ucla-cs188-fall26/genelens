import React,{useId,useRef,useLayoutEffect} from 'react';
import {Search,Loader2} from 'lucide-react';
import {searchSuggestionSource} from '../shared/search-suggestion-source.js';
import {workspaceLocationLabel} from '../shared/workspace-location-context.js';
import {revealGenomeSearchOption} from './genome-search-reveal.js';
import {useGenomeSearchPopup} from './use-genome-search-popup.js';

export default function GenomeSearch({value,matches,suggestionIndex,searching,outcome,onSubmit,onKeyDown,onCompositionStart,onCompositionEnd,onBlur,onChange,onNavigate,decode,location,inputRef}) {
  const locationId=useId(),locationLabel=location?workspaceLocationLabel(location):null;
  const coordinateFirstBase=Number.isSafeInteger(outcome?.start)&&outcome.start>=0?outcome.start+1:1;
  const anchorRef=useRef(null),listRef=useRef(null),options=useRef([]),active=matches[suggestionIndex]?suggestionIndex:-1;
  const popupStyle=useGenomeSearchPopup(anchorRef,listRef,matches);
  useLayoutEffect(()=>{const option=options.current[active];if(active>=0&&option?.match===matches[active])revealGenomeSearchOption(listRef.current,option.node);},[matches,active,popupStyle]);
  return <form ref={anchorRef} className="search-form" onSubmit={onSubmit}>
    <Search size={17} />
    <div className="search-query">
    {locationLabel&&<span className="search-location-summary" id={locationId} data-current-location title={locationLabel}>{locationLabel}</span>}
    <input ref={inputRef}
      aria-label="Search genome"
      aria-describedby={locationLabel?locationId:undefined}
      role="combobox" aria-expanded={matches.length>0} aria-controls="genome-suggestions" aria-autocomplete="list"
      aria-activedescendant={active>=0?`genome-suggestion-${active}`:undefined}
      onKeyDown={onKeyDown}
      placeholder="Search a gene, chromosome or location…"
      value={value}
      onCompositionStart={onCompositionStart}
      onCompositionEnd={onCompositionEnd}
      onBlur={onBlur}
      onChange={onChange}
    />
    </div>
    <button aria-label="Search" disabled={searching}>
      {searching ? <Loader2 size={14} className="spin" /> : <span className="keycap">↵</span>}
    </button>
    {outcome&&outcome.status!=='ready'&&<p className="search-status" role="status" aria-live="polite">
      {outcome.status==='pending'?`Searching for “${outcome.query}” in ${outcome.assembly}…`:outcome.status==='invalid'?`Invalid coordinates “${outcome.query}” in ${outcome.assembly}. Use displayed 1-based inclusive coordinates${Number.isSafeInteger(outcome.size)&&outcome.size>0?` within ${outcome.chrom}:${coordinateFirstBase.toLocaleString()}–${outcome.size.toLocaleString()}`:''}, with start at least ${coordinateFirstBase.toLocaleString()} and no greater than end.`:outcome.status==='unsupported'?`Gene-name lookup is unavailable for this custom sequence (“${outcome.query}”). Enter ${outcome.chrom}${Number.isSafeInteger(outcome.size)&&outcome.size>=coordinateFirstBase?` or displayed coordinates within ${outcome.chrom}:${coordinateFirstBase.toLocaleString()}–${outcome.size.toLocaleString()}`:' or a displayed coordinate interval'}.`:outcome.status==='failed'?`Search unavailable for “${outcome.query}” in ${outcome.assembly}: ${outcome.error}. Use Search to try again.`:`No matches for “${outcome.query}” in ${outcome.assembly}. This search result does not establish biological absence.`}
    </p>}
    {matches.length > 0 && (
      <div ref={listRef} style={popupStyle} className="search-results" id="genome-suggestions" role="listbox">
        {matches.map((m, i) => (
          <button ref={node=>{options.current[i]=node?{node,match:m}:null;}} type="button" key={i} id={`genome-suggestion-${i}`} role="option" aria-selected={active===i} onClick={() => onNavigate(m)}>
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
