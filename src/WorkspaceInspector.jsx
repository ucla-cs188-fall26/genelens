import {humanSequenceTarget} from '../shared/human-sequence-target.js';
import React,{useId,useCallback} from 'react';
import {MousePointer2,X,ArrowUpRight,GitBranch,ChevronRight} from 'lucide-react';
import WindowResize from './PersistedWindowResize.jsx';
import AnnotationInspection from './AnnotationInspection.jsx';
import {resolveFeatureContext} from '../shared/feature-context.js';
import TranscriptPartInspection from './TranscriptPartInspection.jsx';
import ObservedOriginalRecords from './ObservedOriginalRecords.jsx';
import OriginalMetadataInspection from './OriginalMetadataInspection.jsx';
import SavedAnnotationRegions from './SavedAnnotationRegions.jsx';

export default function WorkspaceInspector({open,scrollRef,width,selected,annotationInspection,isLive,onClose,onShowProject,onBrowseReference,onOpenFeature,onHistory,decode,assembly,chrom,tracks,annotationLibrary,sequenceLength,gcContent,annotationCount,source,user,peers,transcriptModels=[],transcriptPreparation,transcriptScope,canInspectTranscript,onInspectTranscript,originalRecordsScope,savedRegionScope,onFrameSavedRegion,onCopySavedRegion}) {
  const featureContext=resolveFeatureContext(selected,{genome:assembly,chrom,tracks});
  const featureTarget=featureContext.status==='available'?humanSequenceTarget(featureContext.start,featureContext.end):null;
  const featureActionId=useId();
  const featureAction=inspectorFeatureAction(featureContext,{isLive,assembly,chrom});
  const originals=selected?.details?.aggregation?.originalFeatures,hasOriginals=Array.isArray(originals);
  const metadata=selected?.details;
  const isSelectionCurrent=useCallback(()=>originalRecordsScope?.isSelectionCurrent?.(selected)===true,[originalRecordsScope,selected]);
  return (
              <aside className={"inspector" + (open ? " open" : "") + (selected ? " has-selection" : "")} hidden={!open} ref={scrollRef} data-ordinary-surface="inspector">
                <WindowResize label="properties" maxWidth={600} anchoredRight persistedWidth={width}/>
                <div className="panel-header">
                  <h3>
                    <MousePointer2 size={15} />
                    Inspector
                  </h3>
                  <span className="chip">
                    {selected ? "SELECTED" : "EXPLORE"}
                  </span>
                  <button aria-label="Close inspector" onClick={onClose}><X size={14} /></button>
                </div>
                {annotationInspection?<AnnotationInspection inspection={annotationInspection} isLive={isLive} onShowProject={onShowProject} onBrowseReference={onBrowseReference}/>:selected ? (
                  <div className="inspection">
                    <span className="eyebrow">{selected.kind}</span>
                    <h2>{decode(selected.name || selected.label)}</h2>
                    <p>
                      {decode(
                        selected.description ||
                          "Genomic feature in the selected interval.",
                      )}
                    </p>
                    <dl>
                      <dt>Assembly</dt>
                      <dd>{featureContext.genome||'Unavailable'}</dd>
                      <dt>Chromosome</dt>
                      <dd>{featureContext.chrom||'Unavailable'}</dd>
                      {featureTarget?.kind==='boundary'?<><dt>Inter-base boundary</dt><dd>{featureTarget.label}</dd></>:<><dt>Start</dt><dd>{featureTarget?.firstBase?.toLocaleString()||'Unavailable'}</dd><dt>End</dt><dd>{featureTarget?.lastBase?.toLocaleString()||'Unavailable'}</dd></>}
                      {selected.strand && (
                        <>
                          <dt>Strand</dt>
                          <dd>{selected.strand}</dd>
                        </>
                      )}
                    </dl>
                    <details><summary>Native feature coordinates</summary><p>Zero-based, end-exclusive [{String(featureContext.start)}, {String(featureContext.end)}).</p></details>
                    {selected.details&&<OriginalMetadataInspection selection={selected} value={metadata} enabled={open} separateAggregationOriginals={hasOriginals}/>}
                    {!selected.details&&<OriginalMetadataInspection selection={selected} value={selected} enabled={open} isCurrent={isSelectionCurrent}/>}
                    {selected.details&&selected.provenance&&<OriginalMetadataInspection selection={selected} value={selected.provenance} enabled={open} isCurrent={isSelectionCurrent} summaryLabel="Original provenance"/>}
                    {hasOriginals&&<ObservedOriginalRecords selection={selected} records={originals} declaredCount={selected.details.aggregation.count} scope={originalRecordsScope}/>}
                    <TranscriptPartInspection preparation={transcriptPreparation} selected={selected} models={transcriptModels} scope={transcriptScope} canInspect={canInspectTranscript} onSelect={onInspectTranscript}/>
                    {featureContext.ucscURL&&<a
                      className="button ucsc-link"
                      href={featureContext.ucscURL}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open in UCSC
                      <ArrowUpRight size={14} />
                    </a>}
                    <button
                      disabled={!featureAction.available}
                      aria-describedby={featureActionId}
                      onClick={onOpenFeature}
                    >
                      {featureAction.label}
                    </button>
                    <p id={featureActionId} {...(featureAction.reason?{role:"status"}:{})}>{featureAction.reason||featureAction.description}</p>
                  </div>
                ) : (
                  <div className="inspector-empty">
                    <MousePointer2 size={28} />
                    <h3>Follow your curiosity</h3>
                    <p>
                      Hover over a base or track for a quick look. Click a
                      feature to inspect its coordinates and source metadata.
                    </p>
                  </div>
                )}
                <div className="inspector-section">
                  <span className="eyebrow">OPEN SEQUENCE</span>
                  {((annotationLibrary || []).length > 0||savedRegionScope?.readOriginal?.().status==='retained') && <SavedAnnotationRegions regions={annotationLibrary||[]} scope={savedRegionScope} onFrame={onFrameSavedRegion} onCopy={onCopySavedRegion}/>}
                  <div className="stat-row">
                    <span>Length</span>
                    <strong>{sequenceLength.toLocaleString()} bp</strong>
                  </div>
                  <div className="stat-row">
                    <span>GC content (all positions)</span>
                    <strong>
                      {gcContent}
                      %
                    </strong>
                  </div>
                  <div className="stat-row">
                    <span>Annotations</span>
                    <strong>{annotationCount}</strong>
                  </div>
                  <div className="stat-row">
                    <span>Data source</span>
                    <strong>{source}</strong>
                  </div>
                </div>
                <div className="inspector-section">
                  <span className="eyebrow">COLLABORATORS</span>
                  {[user, ...peers.map((p) => p.user)]
                    .filter(
                      (u, i, a) => a.findIndex((x) => x.id === u.id) === i,
                    )
                    .map((u) => (
                      <div key={u.id} className="collaborator">
                        <span
                          style={{ background: u.color + "25", color: u.color }}
                        >
                          {u.name[0]}
                        </span>
                        <div>
                          <strong>
                            {u.name}
                            {u.id === user.id ? " (you)" : ""}
                          </strong>
                          <small>
                            {u.guest
                              ? "Guest researcher"
                              : "Signed-in researcher"}
                          </small>
                        </div>
                        <span className="status-dot" />
                      </div>
                    ))}
                  <small>
                    Edits, annotations and view changes are recorded in the
                    shared timeline.
                  </small>
                </div>
                <div className="inspector-tip">
                  <GitBranch size={18} />
                  <strong>Every idea has a history.</strong>
                  <p>
                    Compare revisions, replay your work, or return to an earlier
                    version.
                  </p>
                  <button
                    className="text-button"
                    onClick={onHistory}
                  >
                    Explore version history
                    <ChevronRight size={13} />
                  </button>
                </div>
              </aside>
  );
}

export function inspectorFeatureAction(context,{isLive,assembly,chrom}){
 const label=context.status==='available'?(context.external?'Open editable reference sequence':'Frame working feature'):'Inspect feature sequence availability';
 const reason=!isLive?'Return to live before framing a working feature or opening editable reference DNA.':context.status!=='available'?context.reason:!context.external&&(context.genome!==assembly||context.chrom!==chrom)?'This feature has no matching working sequence in the displayed assembly and chromosome.':'';
 const description=context.external?'Opens reference DNA for editing. Existing working DNA stays in its current workspace.':'Frames the existing working sequence and shows its sequence panel.';
 return {label,available:!reason,reason,description};
}
