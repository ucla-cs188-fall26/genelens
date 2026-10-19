import React, { useState } from "react";

export function FeatureList({ data, view, onSelect }) {
  const [filter, setFilter] = useState(""), [page, setPage] = useState(0);
  const records = (data?.tracks || []).flatMap(t => (t.features || []).map(f => ({ ...f, kind: t.kind, track: t.id, provenance: f.provenance || t.provenance }))).filter(f => f.end > view.center - view.span / 2 && f.start < view.center + view.span / 2 && `${f.name} ${f.track}`.toLowerCase().includes(filter.toLowerCase()));
  return <section className="feature-list" aria-label="Accessible genomic features"><input aria-label="Find evidence record" placeholder="Filter active evidence" value={filter} onChange={e => { setFilter(e.target.value); setPage(0); }}/><p>{records.length} records in view. Page {page + 1}.</p>
    <ul>{records.slice(page * 50, page * 50 + 50).map((f,i) => <li key={f.id || `${page}-${i}`}><button onClick={() => onSelect(f)}>{f.name || f.kind} · {f.start + 1}–{f.end}{f.value != null ? ` · ${f.value}` : ""}</button></li>)}</ul>
    <button disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous records</button><button disabled={(page + 1) * 50 >= records.length} onClick={() => setPage(p => p + 1)}>Next records</button>
  </section>;
}
