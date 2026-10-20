import React,{lazy,Suspense,useLayoutEffect,useRef,useState} from 'react';
import SequenceTracks from './SequenceTracks.jsx';
const GenomeScene=lazy(()=>import('./GenomeScene.jsx'));
const noop=()=>{};

class SnapshotSceneBoundary extends React.Component{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?<p role="alert">3D inspection is unavailable. The original snapshot tracks and source remain available below.</p>:this.props.children;}
}

export default function RunSnapshotInspection({inspection,onClose}){
 const dialog=useRef(),close=useRef(),[view,setView]=useState(inspection.view),[selected,setSelected]=useState(inspection.selectedFeature),[range,setRange]=useState(inspection.selectedRange),[strand,setStrand]=useState('+'),[tracksOpen,setTracksOpen]=useState(false);
 useLayoutEffect(()=>{
  const previous=document.activeElement;close.current?.focus();
  const contain=event=>{if(dialog.current&&!dialog.current.contains(event.target))close.current?.focus();};
  document.addEventListener('focusin',contain);
  return()=>{document.removeEventListener('focusin',contain);if(previous?.isConnected)previous.focus();};
 },[]);
 const keydown=event=>{
  event.stopPropagation();
  if(event.key==='Escape'){event.preventDefault();onClose();return;}
  if(event.key==='Tab'){
   const items=[...dialog.current.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"],a[href]')].filter(node=>node.getClientRects().length);
   const first=items[0],last=items.at(-1);
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
  }
 };
 const frame=feature=>setView(previous=>({...previous,center:(feature.start+feature.end)/2,span:Math.max(36,(feature.end-feature.start)*1.4),camera:null}));
 const select=(feature,{zoom=false}={})=>{setSelected(feature);if(Number.isFinite(feature.start)&&Number.isFinite(feature.end))setRange({start:Math.max(0,feature.start-inspection.state.start),end:Math.min(inspection.state.sequence.length,feature.end-inspection.state.start)});if(zoom)frame(feature);};
 const exact=coordinate=>{if(!Number.isFinite(coordinate)||coordinate<inspection.state.start||coordinate>=inspection.state.start+inspection.state.sequence.length)return;setView(previous=>({...previous,center:coordinate,span:36,sceneLevel:'sequence',camera:null}));};
 const zoom=factor=>setView(previous=>({...previous,span:Math.max(12,Math.min(Math.max(36,inspection.state.sequence.length*2),previous.span*factor)),camera:null}));
 return <div className="modal-backdrop" onKeyDown={keydown}>
  <section ref={dialog} className="modal run-snapshot-inspection" role="dialog" aria-modal="true" aria-label="Original run snapshot" style={{width:'min(1100px,96vw)',maxHeight:'92vh'}}>
   <header className="panel-header"><h2>Original run snapshot — read only</h2><button ref={close} onClick={onClose} aria-label="Close original run snapshot">Close</button></header>
   <p>Run {inspection.identity.runId} · {inspection.identity.module} · revision {inspection.identity.revision??'unknown legacy revision'}</p>
   <p>{inspection.state.genome} / {inspection.state.chrom} · original {inspection.identity.coordinateDomain} coordinates {inspection.target.start0}–{inspection.target.end0} (zero-based, half-open).</p>
   <p role="status">Original recorded sequence and results only. This is not the current working DNA or inferred reference context. Your working construct, draft and history are unchanged.</p>
   <div><button onClick={()=>{setView(inspection.view);setSelected(inspection.selectedFeature);setRange(inspection.selectedRange);}}>Frame original result</button><button onClick={()=>zoom(.7)}>Zoom in snapshot</button><button onClick={()=>zoom(1.4)}>Zoom out snapshot</button><button onClick={()=>setView(previous=>({...previous,camera:null}))}>Reset snapshot view</button><button onClick={()=>setStrand(previous=>previous==='+'?'-':'+')}>Snapshot strand {strand}</button><button aria-expanded={tracksOpen} onClick={()=>setTracksOpen(value=>!value)}>Snapshot 2D tracks</button></div>
   <div className="scene snapshot-scene" data-scene-popup-root="snapshot" style={{height:'min(52vh,480px)',minHeight:250,position:'relative'}}>
    <SnapshotSceneBoundary><Suspense fallback={<p>Loading original snapshot 3D…</p>}><GenomeScene workspaceId={`snapshot:${inspection.identity.workspaceId}:${inspection.identity.runId}`} state={inspection.state} data={inspection.data} view={view} chromosomes={[]} sceneLevel="sequence" interactionMode="inspect" strand={strand} readOnly selectedFeature={selected} selectedRange={range} peers={[]} onSelect={select} onRequestExact={exact} onInspect={select} onHover={noop} onRange={setRange} onFocusRecord={frame} onNavigate={(center,span)=>setView(previous=>({...previous,center,span,camera:null}))} onCameraChange={camera=>setView(previous=>({...previous,camera}))} onGenomicPan={(delta,camera)=>setView(previous=>({...previous,center:Math.max(inspection.state.start,Math.min(inspection.state.start+inspection.state.sequence.length,previous.center+delta)),camera}))} onKeepConventional={()=>setTracksOpen(true)}/></Suspense></SnapshotSceneBoundary>
   </div>
   {tracksOpen&&<SequenceTracks workspaceId={`snapshot:${inspection.identity.workspaceId}:${inspection.identity.runId}`} historyIndex={inspection.identity.revision??null} readOnly strand={strand} sequenceLabel="Original run DNA" state={inspection.state} data={inspection.data} view={view} onSelect={select} onHover={noop} onRange={setRange} selectedRange={range} peers={[]} onZoom={zoom}/>}
   <details><summary>Original result records ({inspection.data.tracks.reduce((count,track)=>count+track.features.length,0)})</summary>{inspection.data.tracks.flatMap(track=>track.features.map(feature=><button key={feature.id} title="Inspect original record; Ctrl-click to frame" onClick={event=>select(feature,{zoom:event?.ctrlKey===true})}>{feature.name} · {feature.start}–{feature.end} · {feature.strand}</button>))}</details>
   {!inspection.data.tracks.length&&<p>No validated spatial result records are available for this output. The declared original source interval is highlighted; it is not a reconstructed result geometry.</p>}
  </section>
 </div>;
}
