import {automaticMotifPresentationColor,isGeneratedAutomaticMotifTrack,AUTOMATIC_MOTIF_OUTLINE} from '../shared/automatic-motif-presentation.js';
import React from "react";
import WindowResize from './PersistedWindowResize.jsx';
import { Layers, ChevronDown } from "lucide-react";
import { TRACK_COLORS } from "./SequenceTracks.jsx";
import { isSignalTrack } from "./track-projection.js";
import {evidenceDisplayStatus,emptyEvidenceMessage} from '../shared/evidence-display-status.js';

// Match the responsive CSS anchor, evaluated again during restoration/resize.
const contextHorizontalAnchor=panel=>window.innerWidth>=900&&panel?.closest?.('.scene-with-dock')?'right':'left';

/** Visible metadata context; absence is not interpreted as a negative assay. */
export default function GenomeContext({ state, view, data, level, overview, loadingOverview, overviewStatus,overviewError,onRetryOverview,workingGeneOverview, onTracks,embedded=false }) {
  const minimum = view.center - view.span / 2, maximum = view.center + view.span / 2;
  const tracks = (data?.tracks || []).filter(track => state.overlays[track.kind] !== false && state.overlays[track.id] !== false);
  const genes = tracks.filter(track => track.kind === "genes").flatMap(track => track.features || [])
    .filter(feature => feature.start < maximum && feature.end > minimum);
  const allGeneNames = [...new Set(genes.map(gene => gene.name || gene.label).filter(Boolean))];
  const geneNames = allGeneNames.slice(0, 5);
  const project=state.genome==='custom';
  const workingSummary=workingGeneOverview?<><small>Working construct · {state.chrom} · {state.sequence.length?`absolute project coordinates ${(state.start+1).toLocaleString()}–${(state.start+state.sequence.length).toLocaleString()}`:`empty DNA at project origin ${state.start.toLocaleString()}`}</small><p>{workingGeneOverview.counts.mappedSources} mapped gene/transcript source records · {workingGeneOverview.counts.displayedFragments} of {workingGeneOverview.counts.totalFragments} exact fragments displayed{workingGeneOverview.truncated?' · partial observed evidence':''}</p><small>Observed source records are not deduplicated biological genes. Neutral regions do not establish absent genes or complete genome coverage.</small>{!workingGeneOverview.counts.totalFragments&&<small>No eligible displayed working gene annotation in the current evidence.</small>}{workingGeneOverview.warnings.map((warning,index)=><small key={index}>{warning}</small>)}</>:<small>Working gene evidence summary unavailable; no reference gene map is requested for custom DNA.</small>;
  return <details className="genome-context" open={embedded||undefined}>
    <summary><Layers size={12} /> <span className="genome-context-label">GENOMIC CONTEXT</span><ChevronDown size={12} /></summary>
    {!embedded&&<WindowResize label="genomic context" minWidth={200} minHeight={120} horizontalAnchor={contextHorizontalAnchor}/>}
    <div className="genome-context-body">
      {state.sourceManifest&&<div className="context-source" aria-label="Reference source provenance">
        <strong>{state.sourceManifest.representation||'Schematic'} · {state.sourceManifest.organism||state.genome} · {state.sourceManifest.assemblyName||state.genome}</strong>
        <small>{state.sourceManifest.sourceStatus||state.source} · retrieved {state.sourceManifest.retrievedAt||'date not supplied'}</small>
        {state.sourceManifest.sourceDates&&Object.entries(state.sourceManifest.sourceDates).map(([name,date])=><small key={name}>{name} source date: {date||'not supplied'}</small>)}
        {state.sourceManifest.meaning&&<small>{state.sourceManifest.meaning}</small>}
      </div>}
      {level === "chromosome" && project ? <>
        <strong>Observed working gene/transcript regions</strong>
        <small>Colors identify source records, not expression or activity.</small>
        {workingGeneOverview?.identityColorPolicy&&<small>{workingGeneOverview.identityColorPolicy.meaning} {workingGeneOverview.identityColorPolicy.neighborRecurrences>0?`${workingGeneOverview.identityColorPolicy.neighborRecurrences} neighboring boundaries reuse close colors; light/dark outlines provide a secondary cue, not a unique identifier.`:'Neighboring observed regions use contrasting colors. Light/dark outlines are identity aids, not additional genomic extent.'}</small>}
        {workingSummary}
      </> : level === "chromosome" ? <>
        <strong>Annotated gene regions</strong>
        <div className="gene-identity-legend" aria-label="Gene region colors">{["#b789c5", "#72bac8", "#cdae70", "#82bc82", "#c58d85"].map(color => <i key={color} style={{ background: color }} />)}</div>
        <small>Distinct colors identify genes · not gene expression</small><small>Neutral regions: intergenic or unobserved when data is partial.</small>
        <p>{loadingOverview ? "Loading chromosome gene map…" : overviewStatus==='failed'?"Chromosome gene map read failed; evidence unavailable.":overview ? `${overview.track?.label || "Gene annotations"}${overview.truncated ? " · partial data" : ""}` : "Gene map unavailable"}</p>
        {overviewStatus==='failed'&&<><small>{overviewError}</small><button type="button" onClick={onRetryOverview}>Retry chromosome genes</button></>}
        {overview?.warnings?.map((warning, index) => <small key={index}>{warning}</small>)}
      </> : level === "genome" && project ? <>
        <strong>Working construct atlas</strong><small>Opened DNA length scaled to base pairs; local project coordinates, not a complete reference genome or physical folding.</small>
        {workingSummary}
      </> : level === "genome" ? <>
        <strong>Reference chromosome atlas</strong><small>Length scaled to base pairs; not physical folding.</small><small>Choose a chromosome to see its gene map.</small>
      </> : <>
        <div className="context-gene-names"><i style={{ background: TRACK_COLORS.genes }} /> <strong>{geneNames.length ? geneNames.join(" · ") : "No named genes in loaded tracks"}</strong></div>
        {allGeneNames.length>geneNames.length&&<small>{geneNames.length} of {allGeneNames.length} distinct loaded current-query gene names shown · {allGeneNames.length-geneNames.length} not shown. Names are not a biological gene census.</small>}
        {tracks.length>6&&<small>6 of {tracks.length} enabled loaded tracks shown · {tracks.length-6} not shown. Open genome tracks to inspect all enabled tracks and their status.</small>}
        {tracks.slice(0, 6).map(track => {
          const features = (track.features || []).filter(feature => feature.start < maximum && feature.end > minimum);
          return <div className="context-track-row" key={track.id}>
            <i style={{ background: automaticMotifPresentationColor(track,TRACK_COLORS[track.kind] || TRACK_COLORS.custom),boxShadow:isGeneratedAutomaticMotifTrack(track)?`inset 0 0 0 1px ${AUTOMATIC_MOTIF_OUTLINE}`:undefined }} />
            <span title={track.label || track.id}>{track.label || track.id}</span>
            <small>{evidenceDisplayStatus(track)} · {features.length ? `${features.length} ${isSignalTrack(track) ? "signal bins" : track.kind === "methylation" ? "sites" : "regions"}` : emptyEvidenceMessage(track,state)}</small>
          </div>;
        })}
        {!tracks.length && <small>{state.genome === "custom" ? "No evidence tracks attached to this project sequence." : "Reference tracks are loading or unavailable. DNA alone does not show gene activity."}</small>}
        {data?.warnings?.length > 0 && <small>{data.warnings.join(" · ")}</small>}
      </>}
      <button onClick={onTracks}>Open genome tracks</button>
    </div>
  </details>;
}
