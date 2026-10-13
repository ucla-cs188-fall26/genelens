import React, {useRef} from "react";
import WindowResize from './WindowResize.jsx';
import { Layers, ChevronDown } from "lucide-react";
import { TRACK_COLORS } from "./SequenceTracks.jsx";
import { isSignalTrack } from "./track-projection.js";
import {evidenceDisplayStatus,emptyEvidenceMessage} from '../shared/evidence-display-status.js';

/** Visible metadata context; absence is not interpreted as a negative assay. */
export default function GenomeContext({ state, view, data, level, overview, loadingOverview, onTracks }) {
  const openSize=useRef(null);
  const minimum = view.center - view.span / 2, maximum = view.center + view.span / 2;
  const tracks = (data?.tracks || []).filter(track => state.overlays[track.kind] !== false && state.overlays[track.id] !== false);
  const genes = tracks.filter(track => track.kind === "genes").flatMap(track => track.features || [])
    .filter(feature => feature.start < maximum && feature.end > minimum);
  const geneNames = [...new Set(genes.map(gene => gene.name || gene.label).filter(Boolean))].slice(0, 5);
  return <details className="genome-context" onToggle={event=>{const node=event.currentTarget;if(!node.open){for(const property of ['width','height','bottom','left','top','max-height'])node.style.removeProperty(property);}else if(openSize.current){node.style.width=`${openSize.current.width}px`;node.style.height=`${openSize.current.height}px`;}}}>
    <summary><Layers size={12} /> <span className="genome-context-label">GENOMIC CONTEXT</span><ChevronDown size={12} /></summary>
    <WindowResize label="genomic context" minWidth={200} minHeight={120} onResize={size=>{openSize.current=size;}}/>
    <div className="genome-context-body">
      {state.sourceManifest&&<div className="context-source" aria-label="Reference source provenance">
        <strong>{state.sourceManifest.representation||'Schematic'} · {state.sourceManifest.organism||state.genome} · {state.sourceManifest.assemblyName||state.genome}</strong>
        <small>{state.sourceManifest.sourceStatus||state.source} · retrieved {state.sourceManifest.retrievedAt||'date not supplied'}</small>
        {state.sourceManifest.sourceDates&&Object.entries(state.sourceManifest.sourceDates).map(([name,date])=><small key={name}>{name} source date: {date||'not supplied'}</small>)}
        {state.sourceManifest.meaning&&<small>{state.sourceManifest.meaning}</small>}
      </div>}
      {level === "chromosome" ? <>
        <strong>Annotated gene regions</strong>
        <div className="gene-identity-legend" aria-label="Gene region colors">{["#b789c5", "#72bac8", "#cdae70", "#82bc82", "#c58d85"].map(color => <i key={color} style={{ background: color }} />)}</div>
        <small>Distinct colors identify genes · not gene expression</small><small>Neutral regions: intergenic or unobserved when data is partial.</small>
        <p>{loadingOverview ? "Loading chromosome gene map…" : overview ? `${overview.track?.label || "Gene annotations"}${overview.truncated ? " · partial data" : ""}` : "Gene map unavailable"}</p>
        {overview?.warnings?.map((warning, index) => <small key={index}>{warning}</small>)}
      </> : level === "genome" ? <>
        <strong>Reference chromosome atlas</strong><small>Length scaled to base pairs; not physical folding.</small><small>Choose a chromosome to see its gene map.</small>
      </> : <>
        <div className="context-gene-names"><i style={{ background: TRACK_COLORS.genes }} /> <strong>{geneNames.length ? geneNames.join(" · ") : "No named genes in loaded tracks"}</strong></div>
        {tracks.slice(0, 6).map(track => {
          const features = (track.features || []).filter(feature => feature.start < maximum && feature.end > minimum);
          return <div className="context-track-row" key={track.id}>
            <i style={{ background: TRACK_COLORS[track.kind] || TRACK_COLORS.custom }} />
            <span title={track.label || track.id}>{track.label || track.id}</span>
            <small>{evidenceDisplayStatus(track)} · {features.length ? `${features.length} ${isSignalTrack(track) ? "signal bins" : track.kind === "methylation" ? "sites" : "regions"}` : emptyEvidenceMessage(track)}</small>
          </div>;
        })}
        {!tracks.length && <small>{state.genome === "custom" ? "No evidence tracks attached to this project sequence." : "Reference tracks are loading or unavailable. DNA alone does not show gene activity."}</small>}
        {data?.warnings?.length > 0 && <small>{data.warnings.join(" · ")}</small>}
      </>}
      <button onClick={onTracks}>Open genome tracks</button>
    </div>
  </details>;
}
