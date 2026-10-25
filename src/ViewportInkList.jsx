import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {useViewportInkInspection} from './use-viewport-ink-inspection.js';
import {viewportInkLabel,viewportInkPreview,viewportInkAnchor,viewportInkMetadata} from '../shared/viewport-ink-inspection.js';

/** Saved viewport ink is not a genomic/locus annotation or an in-progress draft. */
export default function ViewportInkList({annotations=[],workspaceId,userId,isLive=true,readOnly=false,onRemove,onError,inspectionScope,readRestoreAvailability,onRestoreSavedView,returnFocusBeforeClose=false}){
  const inspection=useViewportInkInspection({annotations,workspaceId,userId,isLive,readOnly,inspectionScope,readRestoreAvailability,onRestoreSavedView,returnFocusBeforeClose});
  const owner=useRef(null),latest=useRef(null),context=[workspaceId,userId,isLive,readOnly];
  if(!owner.current||context.some((value,index)=>!Object.is(value,owner.current.context[index])))owner.current={context};
  const token=owner.current,[pagination,setPagination]=useState(()=>({owner:token,page:0}));
  latest.current={token,ids:new Set(annotations.map(item=>item.id)),onRemove,onError,isLive,readOnly};
  useLayoutEffect(()=>{owner.current=token;return()=>{if(owner.current===token)owner.current=null;};},[token]);
  const lastPage=Math.max(0,Math.ceil(annotations.length/6)-1),page=pagination.owner===token?Math.min(lastPage,pagination.page):0;
  useEffect(()=>{if(pagination.owner!==token||pagination.page!==page)setPagination({owner:token,page});},[token,page,pagination]);
  const current=()=>owner.current===token&&latest.current?.token===token;
  const remove=async id=>{
    const active=latest.current;if(!current()||!active.isLive||active.readOnly||!active.ids.has(id))return;
    try{await active.onRemove?.(id);}catch(error){if(current())latest.current.onError?.(error.message||String(error));}
  };
  const changePage=next=>{if(current())setPagination({owner:token,page:Math.max(0,Math.min(lastPage,next))});};
  const items=[...annotations].reverse().slice(page*6,page*6+6);
  const selected=inspection.selected,preview=selected?viewportInkPreview(selected.record):null,recordedAnchor=selected?viewportInkAnchor(selected.record):null,recorded=selected?viewportInkMetadata(selected.record):null;
  return <section ref={inspection.listRootRef} aria-label="Saved viewport ink" style={{maxHeight:'min(35vh,300px)',overflowY:'auto',overflowWrap:'anywhere',minWidth:0}}>
    <small>{annotations.length} saved viewport annotation{annotations.length===1?'':'s'} · newest first · Page {page+1} of {lastPage+1}. These are view-bound marks, not genomic intervals.</small>
    {!items.length&&<p>No saved viewport ink.</p>}
    {!inspection.ready&&<p>Read-only mark inspection is unavailable until the current workspace connection is ready.</p>}
    <ul>{items.map((ink,offset)=>{const index=annotations.length-1-page*6-offset,label=viewportInkLabel(ink,index);return <li key={`${index}:${ink.id}`}><strong>{label}</strong><button type="button" aria-label={`Inspect ${label} (saved mark ${index+1})`} disabled={!inspection.ready} onClick={event=>inspection.inspect(ink,index,annotations,event.currentTarget)}>Inspect</button><button type="button" aria-label={`Remove freeform annotation ${ink.id}`} disabled={!isLive||readOnly} onClick={()=>remove(ink.id)}>Remove {ink.label||'ink stroke'}</button><small>{ink.id}{ink.anchor?` · ${ink.anchor.genome} ${ink.anchor.chrom} · ${ink.anchor.sceneLevel} view · center ${ink.anchor.center}, span ${ink.anchor.span} bp`:''}</small></li>;})}</ul>
    {selected&&<section ref={inspection.inspectionRef} role="region" aria-label="Saved viewport ink inspection">
      <h4 ref={inspection.headingRef} tabIndex={-1}>{viewportInkLabel(selected.record,selected.index)}</h4><p>This mark is attached to a saved view location. Its points are positions within that viewport, not genomic intervals.</p><p>The preview uses normalized points. Original viewport dimensions were not stored.</p>
      {preview.ready?<svg role="img" aria-label="Retained viewport mark preview" viewBox="0 0 1 1" preserveAspectRatio="xMidYMid meet" style={{width:'100%',height:160,border:'1px solid currentColor'}}><polyline points={preview.points} fill="none" stroke={preview.color} strokeWidth="0.006"/>{preview.label&&<text x={preview.x} y={preview.y} fontSize="0.05" fill="currentColor">{preview.label}</text>}</svg>:<p>{preview.reason}</p>}
      <dl><dt>Saved occurrence</dt><dd>{selected.index+1}</dd><dt>Recorded ID</dt><dd>{typeof recorded.id==='string'?recorded.id:'Unavailable'}</dd><dt>Author</dt><dd>{typeof recorded.author==='string'?recorded.author:'Unavailable'}</dd><dt>Recorded color</dt><dd>{typeof recorded.color==='string'?recorded.color:'Unavailable'}</dd><dt>Retained points</dt><dd>{recorded.pointCount??'Unavailable'}</dd><dt>Assembly</dt><dd>{typeof recordedAnchor.genome==='string'?recordedAnchor.genome:'Unavailable'}</dd><dt>Chromosome</dt><dd>{typeof recordedAnchor.chrom==='string'?recordedAnchor.chrom:'Unavailable'}</dd><dt>View level</dt><dd>{typeof recordedAnchor.sceneLevel==='string'?recordedAnchor.sceneLevel:'Unavailable'}</dd><dt>View center</dt><dd>{Number.isFinite(recordedAnchor.center)?recordedAnchor.center:'Unavailable'}</dd><dt>View span</dt><dd>{Number.isFinite(recordedAnchor.span)?`${recordedAnchor.span} bp`:'Unavailable'}</dd></dl>
      <p>Camera orientation was not stored with this mark.</p><button type="button" disabled={!inspection.restoreAvailability.enabled} onClick={inspection.restore}>Restore saved view location</button>{!inspection.restoreAvailability.enabled&&<p>{inspection.restoreAvailability.reason}</p>}{inspection.message&&<p role="status">{inspection.message}</p>}<button type="button" onClick={inspection.close}>Close ink inspection</button>
    </section>}
    {annotations.length>6&&<div><button type="button" disabled={page===0} onClick={()=>changePage(page-1)}>Newer viewport annotations</button><button type="button" disabled={page===lastPage} onClick={()=>changePage(page+1)}>Older viewport annotations</button></div>}
  </section>;
}
