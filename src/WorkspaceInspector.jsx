import React from 'react';
import {MousePointer2,X,ArrowUpRight,GitBranch,ChevronRight} from 'lucide-react';
import WindowResize from './PersistedWindowResize.jsx';
import AnnotationInspection from './AnnotationInspection.jsx';
import {resolveFeatureContext} from '../shared/feature-context.js';
import TranscriptPartInspection from './TranscriptPartInspection.jsx';
import ObservedOriginalRecords from './ObservedOriginalRecords.jsx';

export default function WorkspaceInspector({open,scrollRef,width,selected,annotationInspection,isLive,onClose,onShowProject,onBrowseReference,onOpenFeature,onHistory,decode,assembly,chrom,tracks,annotationLibrary,sequenceLength,gcContent,annotationCount,source,user,peers,transcriptModels=[],transcriptScope,canInspectTranscript,onInspectTranscript,originalRecordsScope}) {
  const featureContext=resolveFeatureContext(selected,{genome:assembly,chrom,tracks});
  const originals=selected?.details?.aggregation?.originalFeatures,hasOriginals=Array.isArray(originals);
  const metadata=hasOriginals?{...selected.details,aggregation:Object.fromEntries(Object.entries(selected.details.aggregation).filter(([key])=>key!=='originalFeatures'))}:selected?.details;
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
                      <dt>Start</dt>
                      <dd>{featureContext.status==='available'?(featureContext.start+1).toLocaleString():'Unavailable'}</dd>
                      <dt>End</dt>
                      <dd>{featureContext.status==='available'?featureContext.end.toLocaleString():'Unavailable'}</dd>
                      {selected.strand && (
                        <>
                          <dt>Strand</dt>
                          <dd>{selected.strand}</dd>
                        </>
                      )}
                    </dl>
                    {selected.details && (
                      <details open>
                        <summary>Source feature details</summary>
                        <div className="feature-details">
                          {Object.entries(metadata).map(([k, v]) => (
                            <div key={k}>
                              <span>{k}</span>
                              <code style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:300,overflow:'auto'}}>{v!==null&&typeof v==='object'?JSON.stringify(v,null,2):String(v)}</code>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                    {hasOriginals&&<ObservedOriginalRecords selection={selected} records={originals} declaredCount={selected.details.aggregation.count} scope={originalRecordsScope}/>}
                    <TranscriptPartInspection selected={selected} models={transcriptModels} scope={transcriptScope} canInspect={canInspectTranscript} onSelect={onInspectTranscript}/>
                    {featureContext.ucscURL&&<a
                      className="button ucsc-link"
                      href={featureContext.ucscURL}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open in UCSC
                      <ArrowUpRight size={14} />
                    </a>}
                    {featureContext.status!=='available'&&<p role="status">{featureContext.reason}</p>}
                    <button
                      disabled={!isLive||featureContext.status!=='available'||!featureContext.external&&(featureContext.genome!==assembly||featureContext.chrom!==chrom)}
                      onClick={onOpenFeature}
                    >
                      Open feature sequence
                    </button>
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
                  {(annotationLibrary || []).length > 0 && <details>
                    <summary>Saved annotation regions ({annotationLibrary.length})</summary>
                    <small>Retained across navigation. Reopening identical DNA at the same locus restores its annotations.</small>
                    {annotationLibrary.map((region, index) => <div key={index} className="saved-annotation-region">
                      <strong>{region.genome} · {region.chrom}:{region.start + 1}</strong>
                      <small>{region.annotations.map(item => item.label).join(" · ") || "No active annotations"}</small>
                    </div>)}
                  </details>}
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
