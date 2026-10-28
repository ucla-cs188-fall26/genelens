import React, {useMemo, useState,useRef,useLayoutEffect} from 'react';
import {filterReferenceSequences} from '../shared/reference-sequences.js';

export default function ReferenceSequencePicker({assembly, sequences, disabled, onOpen,unavailableReason,onRetry}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [limit, setLimit] = useState(50);
  const [open,setOpen]=useState(false),opened=useRef(false);
  const intent=useRef({}),latest=useRef({query:'',category:'all',limit:50}),[navigationIntent,setNavigationIntent]=useState(intent.current);
  const matching = useMemo(() => filterReferenceSequences(sequences, query, category), [sequences, query, category]);
  // Labels depend on immutable catalogue/page inputs, not camera or callback churn.
  const visible = useMemo(()=>open?matching.slice(0,limit).map(sequence=>({sequence,sizeLabel:sequence.size.toLocaleString()})):[],[matching,limit,open]);
  const owner=useMemo(()=>({}),[assembly,sequences,disabled,onOpen,onRetry,unavailableReason,query,category,limit,navigationIntent,open]),committed=useRef(null);
  useLayoutEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
  const current=()=>opened.current&&committed.current===owner&&intent.current===navigationIntent;
  const retireIntent=()=>{const next={};intent.current=next;setNavigationIntent(next);};
  function changeQuery(next){if(!opened.current||committed.current!==owner||typeof next!=='string'||next===latest.current.query)return;latest.current={...latest.current,query:next,limit:50};retireIntent();setQuery(next);setLimit(50);}
  function changeCategory(next){if(!opened.current||committed.current!==owner||typeof next!=='string'||next===latest.current.category)return;latest.current={...latest.current,category:next,limit:50};retireIntent();setCategory(next);setLimit(50);}
  function showNext(){if(!current()||latest.current.limit>=matching.length)return;const next=latest.current.limit+50;latest.current={...latest.current,limit:next};retireIntent();setLimit(next);}
  return <details className="sidebar-section" open={open} onToggle={event=>{if(committed.current!==owner)return;const next=event.currentTarget.open;if(next===opened.current)return;opened.current=next;retireIntent();setOpen(next);}}>
    <summary>Reference sequences</summary>
    {open&&<section aria-label="Reference sequence catalog">
      <small>Assembly: {assembly}. Categories are inferred from sequence names; other sequences remain discoverable.</small>
      {disabled&&<p role="status">{unavailableReason||'Reference sequence browsing is unavailable in this context.'}</p>}
      {disabled&&typeof onRetry==='function'&&<button onClick={()=>{if(current())onRetry();}}>Retry reference metadata</button>}
      <label>Find reference sequence<input value={query} onChange={event=>changeQuery(event.target.value)} /></label>
      <label>Sequence category<select value={category} onChange={event=>changeCategory(event.target.value)}>
        <option value="all">All sequences</option>
        <option value="chromosome">Named chromosomes</option>
        <option value="alternate">Alternate loci</option>
        <option value="unplaced">Unplaced sequences</option>
        <option value="unlocalized">Unlocalized sequences</option>
        <option value="other">Other / scaffolds / unknown</option>
      </select></label>
      <p>{matching.length} matching sequences; showing {Math.min(limit, matching.length)}.</p>
      {visible.map(({sequence,sizeLabel}) => <button key={sequence.name} disabled={disabled} onClick={() => {if(current()&&!disabled)onOpen(sequence);}}
        aria-label={`Open reference sequence ${sequence.name}`}>
        {sequence.name} Â· {sizeLabel} bp
      </button>)}
      {matching.length > limit && <button onClick={showNext}>Show next 50 sequences</button>}
    </section>}
  </details>;
}
