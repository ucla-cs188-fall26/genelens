import React, {useMemo, useState} from 'react';
import {filterReferenceSequences} from '../shared/reference-sequences.js';

export default function ReferenceSequencePicker({assembly, sequences, disabled, onOpen}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [limit, setLimit] = useState(50);
  const matching = useMemo(() => filterReferenceSequences(sequences, query, category), [sequences, query, category]);
  return <details className="sidebar-section">
    <summary>Reference sequences</summary>
    <section aria-label="Reference sequence catalog">
      <small>Assembly: {assembly}. Categories are inferred from sequence names; other sequences remain discoverable.</small>
      <label>Find reference sequence<input value={query} onChange={event => {setQuery(event.target.value); setLimit(50);}} /></label>
      <label>Sequence category<select value={category} onChange={event => {setCategory(event.target.value); setLimit(50);}}>
        <option value="all">All sequences</option>
        <option value="chromosome">Named chromosomes</option>
        <option value="alternate">Alternate loci</option>
        <option value="unplaced">Unplaced sequences</option>
        <option value="unlocalized">Unlocalized sequences</option>
        <option value="other">Other / scaffolds / unknown</option>
      </select></label>
      <p>{matching.length} matching sequences; showing {Math.min(limit, matching.length)}.</p>
      {matching.slice(0, limit).map(sequence => <button key={sequence.name} disabled={disabled} onClick={() => onOpen(sequence)}
        aria-label={`Open reference sequence ${sequence.name}`}>
        {sequence.name} · {sequence.size.toLocaleString()} bp
      </button>)}
      {matching.length > limit && <button onClick={() => setLimit(value => value + 50)}>Show next 50 sequences</button>}
    </section>
  </details>;
}
