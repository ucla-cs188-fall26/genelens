import React, { useEffect, useState } from "react";
import { api, download } from "./api.js";
import { buildAlphaFold3, safeStructureUrl } from "../shared/alphafold.js";

const active = job => ["queued", "running", "submitting", "RUNNING", "PENDING"].includes(job.status);
export default function AlphaFoldPanel({ work, readOnly, onError, onCreate }) {
  const [accession, setAccession] = useState("P04637"), [records, setRecords] = useState(null),
    [config, setConfig] = useState(null), [jobs, setJobs] = useState([]), [searchJobs, setSearchJobs] = useState([]),
    [name, setName] = useState(work.state.name), [type, setType] = useState("dna"),
    [sequence, setSequence] = useState(work.state.sequence), [partners, setPartners] = useState("[]"),
    [seed, setSeed] = useState(1), [consent, setConsent] = useState(false), [busy, setBusy] = useState(false),
    [protein, setProtein] = useState(""), [email, setEmail] = useState(""), [searchConsent, setSearchConsent] = useState(false);
  const base = `/workspaces/${work.id}/alphafold`;
  useEffect(() => {
    let alive = true;
    Promise.all([api("/alphafold/config"), api(base + "/jobs"), api(base + "/similarity")])
      .then(([c, j, s]) => { if (alive) { setConfig(c); setJobs(j); setSearchJobs(s); } }).catch(e => onError(e.message));
    return () => { alive = false; };
  }, [work.id]);
  useEffect(() => {
    if (readOnly || ![...jobs, ...searchJobs].some(active)) return;
    let alive = true, inFlight = false;
    const timer = setInterval(async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const [j, s] = await Promise.all([
          Promise.all(jobs.map(job => active(job) ? api(base + "/jobs/" + job.id) : job)),
          Promise.all(searchJobs.map(job => active(job) ? api(base + "/similarity/" + job.id) : job)),
        ]);
        if (alive) { setJobs(j); setSearchJobs(s); }
      } catch (e) { if (alive) onError(e.message); }
      finally { inFlight = false; }
    }, 10000);
    return () => { alive = false; clearInterval(timer); };
  }, [jobs, searchJobs, readOnly, work.id]);
  async function run(task) {
    setBusy(true);
    try { await task(); } catch (e) { onError(e.message); } finally { setBusy(false); }
  }
  function input() { return { name, type, sequence, seed: Number(seed), partners: JSON.parse(partners) }; }
  async function lookup(id = accession) { setRecords(null); setAccession(id); setRecords(await api("/alphafold/database/" + encodeURIComponent(id.trim()))); }
  return <section className="optimization alphafold-panel">
    <div className="section-title"><div><span className="eyebrow">STRUCTURE LOOKUP & PREDICTION</span><h2>AlphaFold</h2>
      <p>Existing database proteins, similarity search, and new AlphaFold3 jobs are separate workflows. Structure predictions do not verify biological function.</p></div></div>
    {readOnly && <p role="status">Historical sequence snapshot. Live submission and status polling are disabled; job history below is current, not replayed.</p>}
    <div className="studio-grid"><div className="studio-input">
      <h3>Existing protein structures</h3>
      <label className="field-label" htmlFor="af-accession">UniProt accession</label>
      <input id="af-accession" value={accession} onChange={e => setAccession(e.target.value)} />
      <button disabled={busy} onClick={() => run(() => lookup())}>Look up AlphaFold database</button>
      <p>Lookup fetches existing protein predictions—not predictions of your edited DNA. Results may have multiple fragments.</p>
      {records && (records.length ? records.map((record, i) => <article key={(record.entryId || record.modelEntityId || i) + "-" + i}>
        <h4>{record.uniprotDescription || record.entryId || record.modelEntityId || accession}</h4>
        <p>{record.organismScientificName} · residues {record.uniprotStart ?? "?"}–{record.uniprotEnd ?? "?"} · version {record.latestVersion ?? "?"}</p>
        <p>{record.toolUsed || "Prediction method not supplied"} · {record.entryId || record.modelEntityId} · reported global confidence {record.globalMetricValue ?? "not supplied"}</p>
        {[['mmCIF', record.cifUrl], ['PDB', record.pdbUrl], ['Confidence JSON', record.paeDocUrl]].map(([label, url]) => safeStructureUrl(url) && <a key={label} href={safeStructureUrl(url)} target="_blank" rel="noreferrer">{label} ↗ </a>)}
        {record.uniprotSequence && <button onClick={() => { setProtein(record.uniprotSequence); }}>Use protein for similarity search</button>}
      </article>) : <p>No database prediction found for this accession.</p>)}
      <h3>Protein similarity search</h3>
      <p>BLASTP against UniProtKB/Swiss-Prot. A similar protein is not necessarily an identical structure or function, and may not have an AlphaFold entry.</p>
      <label className="field-label" htmlFor="af-protein">Protein sequence / single-record FASTA</label>
      <textarea id="af-protein" className="json-editor" value={protein} onChange={e => setProtein(e.target.value)} />
      <label className="field-label" htmlFor="af-email">Email required by EMBL-EBI</label>
      <input id="af-email" type="email" value={email} onChange={e => setEmail(e.target.value)} />
      <label><input type="checkbox" checked={searchConsent} onChange={e => setSearchConsent(e.target.checked)} /> Send this protein sequence and email to EMBL-EBI for BLAST.</label>
      <button disabled={busy || readOnly || !searchConsent} onClick={() => run(async () => {
        const job = await api(base + "/similarity", { sequence: protein, email, consent: searchConsent }); setSearchJobs(previous => [...previous, job]);
      })}>Find similar proteins</button>
      {searchJobs.map(job => <article key={job.id}><strong>BLAST: {job.status}</strong>
        {job.error && <p>{job.error}</p>}
        {job.noHits && <p>No significant hits reported by BLAST.</p>}
        {job.parsingWarning && <p>{job.parsingWarning}</p>}
        {(job.hits || []).map((hit, i) => <div key={hit.accession || i}>
          <button disabled={busy} onClick={() => run(() => lookup(hit.accession))}>Look up {hit.accession} in AlphaFold DB</button>
          <p>{hit.identityPercent != null ? `${hit.identityPercent}% identity` : "Identity unavailable"} · alignment {hit.alignmentLength ?? "?"} aa · E-value {hit.evalue ?? "?"}. First alignment segment, not whole-query identity.</p>
        </div>)}
        {job.result && <button onClick={() => download("blast-" + job.id + ".txt", job.result, "text/plain")}>Download BLAST report</button>}
        {job.resultTruncated && <p>Stored report truncated to 100,000 characters.</p>}
      </article>)}
    </div><div className="studio-output">
      <h3>New AlphaFold3 input</h3>
      <label className="field-label" htmlFor="af-name">Job name</label><input id="af-name" value={name} onChange={e => setName(e.target.value)} />
      <label className="field-label" htmlFor="af-type">Main chain type</label>
      <select id="af-type" value={type} onChange={e => setType(e.target.value)}><option value="dna">DNA</option><option value="protein">Protein</option><option value="rna">RNA</option></select>
      <label className="field-label" htmlFor="af-sequence">Sequence / single-record FASTA</label>
      <textarea id="af-sequence" className="json-editor" value={sequence} onChange={e => setSequence(e.target.value)} />
      <div className="button-row"><button onClick={() => { setType("dna"); setSequence(work.state.sequence); }}>Use current edited DNA</button>
        <label>Upload FASTA / text <input type="file" accept=".fa,.fasta,.fna,.faa,.txt" onChange={e => run(async () => {
          const file = e.target.files?.[0]; if (!file) return;
          if (file.size > 250000) throw new Error("Upload a file smaller than 250 KB."); setSequence(await file.text());
        })} /></label></div>
      <label className="field-label" htmlFor="af-partners">Partner chains (JSON array: type, sequence, optional id)</label>
      <textarea id="af-partners" value={partners} onChange={e => setPartners(e.target.value)} placeholder={'[{"type":"protein","id":"B","sequence":"MPEPTIDE"}]'} />
      <label className="field-label" htmlFor="af-seed">Random seed</label><input id="af-seed" type="number" min="0" max="2147483647" value={seed} onChange={e => setSeed(e.target.value)} />
      <button disabled={busy} onClick={() => run(() => { const data = buildAlphaFold3(input()); download("alphafold3-input.json", JSON.stringify(data, null, 2)); })}>Export AlphaFold3 JSON</button>
      <button disabled={busy || readOnly || type !== "dna"} onClick={() => run(() => { const data = buildAlphaFold3(input()); onCreate(data.sequences[0].dna.sequence, name); })}>Open DNA in sequence editor</button>
      <p>Exports native alphafold3 dialect v1 (not the AlphaFold Server website format). DNA allows only A/C/G/T; ambiguous bases are rejected. No automatic translation or double-strand partner is assumed. Large inputs may exceed GPU capacity.</p>
      <h3>Connected AF3 backend</h3>
      <p>{config?.configured ? "Configured server-side job adapter. Submission sends this input to that backend." : "Not connected. Configure BIOLENS_AF3_URL and optional BIOLENS_AF3_TOKEN on the BioLens server; export works without a backend."}</p>
      <label><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> I agree to send these sequences to the configured AF3 backend and accept its compute costs.</label>
      <button disabled={busy || readOnly || !config?.configured || !consent} onClick={() => run(async () => {
        const data = input(); buildAlphaFold3(data);
        const job = await api(base + "/jobs", { input: data, consent }); setJobs(previous => [...previous, job]); setConsent(false);
      })}>Submit AlphaFold3 job</button>
      {jobs.map(job => <article key={job.id}><strong>{job.input?.name || "AF3 job"}: {job.status}</strong>
        {job.error && <p>{job.error}</p>}
        {job.results != null && <><pre className="sequence-result">{JSON.stringify(job.results, null, 2)}</pre><button onClick={() => download("af3-results-" + job.id + ".json", JSON.stringify(job.results, null, 2))}>Download job results</button></>}
      </article>)}
    </div></div>
  </section>;
}
