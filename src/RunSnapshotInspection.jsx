import {coordinateBoundaryDescription} from '../shared/advanced-coordinate-draft.js';
import {useWorkspaceViewerNavigation} from './use-workspace-viewer-navigation.js';
import {useViewerWheel} from './use-viewer-wheel.js';
import {NavigationViewAdmissionContext,useNavigationPreferencesContext} from './navigation-preferences.js';
import {boundNavigationView} from '../shared/navigation-wheel.js';
import React,{lazy,Suspense,useLayoutEffect,useRef,useState,useMemo,useInsertionEffect,useContext,useId} from 'react';
import SequenceTracks from './SequenceTracks.jsx';
import SnapshotRecordList from './SnapshotRecordList.jsx';
const GenomeScene=lazy(()=>import('./GenomeScene.jsx'));
const noop=()=>{};

class SnapshotSceneBoundary extends React.Component{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?<p role="alert">3D inspection is unavailable. The original snapshot tracks and source remain available below.</p>:this.props.children;}
}

export default function RunSnapshotInspection({inspection,onClose}){
 const dialog=useRef(),close=useRef(),[view,setView]=useState(inspection.view),[selected,setSelected]=useState(inspection.selectedFeature),[range,setRange]=useState(inspection.selectedRange),[strand,setStrand]=useState('+'),[tracksOpen,setTracksOpen]=useState(false);
 const preferences=useNavigationPreferencesContext(),parentAdmission=useContext(NavigationViewAdmissionContext),sceneElement=useRef(null),pointer=useRef(null),committedOwner=useRef(null),hintId=useId(),[navigationNotice,setNavigationNotice]=useState(null);
 const navigationOwner=useMemo(()=>({}),[inspection,preferences.actorOwner,strand]);useInsertionEffect(()=>{committedOwner.current=navigationOwner;return()=>{if(committedOwner.current===navigationOwner)committedOwner.current=null;};},[navigationOwner]);
 const snapshotCurrent=()=>committedOwner.current===navigationOwner&&preferences.actorCurrent();
 const bounds={start:inspection.state.start,end:inspection.state.start+inspection.state.sequence.length},maxSpan=Math.max(36,inspection.state.sequence.length*2);
 const applySnapshotView=next=>{if(!snapshotCurrent())return;setNavigationNotice(null);setView(previous=>{if(!snapshotCurrent())return previous;const value=typeof next==='function'?next(previous):next;const bounded=(Object.hasOwn(value,'center')&&value.center!==previous.center)||(Object.hasOwn(value,'span')&&value.span!==previous.span)?boundNavigationView({center:value.center??previous.center,span:Math.max(12,Math.min(maxSpan,value.span??previous.span))},bounds):{center:previous.center,span:previous.span};if(!bounded)return previous;const camera=Object.hasOwn(value,'camera')?value.camera:previous.camera;return bounded.center===previous.center&&bounded.span===previous.span&&camera===previous.camera?previous:{...previous,...bounded,camera,sceneLevel:'sequence'};});};
 const snapshotNavigation=useWorkspaceViewerNavigation({owner:navigationOwner,elementRef:sceneElement,pointerRef:pointer,isCurrent:snapshotCurrent,enabled:preferences.available,blocked:false,view,state:inspection.state,range,selected,chromosomes:[],level:'sequence',strand,preferences,runLocalPresentation:callback=>{if(parentAdmission?.keyboardGestureActive)throw Error('Finish the active gesture.');return callback();},applyView:applySnapshotView,resetView:()=>applySnapshotView({...view,camera:null}),onUnavailable:reason=>{if(snapshotCurrent())setNavigationNotice(reason);}});
 const snapshotWheelContext=useMemo(()=>Object.create(snapshotNavigation.wheelContext,{bounds:{get:()=>({start:inspection.state.start,end:inspection.state.start+inspection.state.sequence.length})},maxSpan:{get:()=>Math.max(36,inspection.state.sequence.length*2)}}),[snapshotNavigation.wheelContext,inspection]);
 const snapshotWheel=useViewerWheel({elementRef:sceneElement,context:snapshotWheelContext,ownsEvent:event=>event.target?.tagName==='CANVAS'&&sceneElement.current?.contains(event.target)});

 useLayoutEffect(()=>{
  const previous=document.activeElement;close.current?.focus();
  const contain=event=>{if(dialog.current&&!dialog.current.contains(event.target))close.current?.focus();};
  document.addEventListener('focusin',contain);
  return()=>{document.removeEventListener('focusin',contain);if(previous?.isConnected)previous.focus();};
 },[]);
 const keydown=event=>{
  event.stopPropagation();
  if(event.key==='Escape'){event.preventDefault();if(committedOwner.current===navigationOwner&&preferences.scopeCurrent())onClose();return;}
  if(event.key==='Tab'){
   const items=[...dialog.current.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"],a[href]')].filter(node=>node.getClientRects().length);
   const first=items[0],last=items.at(-1);
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
  }
 };
 const localState=(setter,next)=>{if(snapshotCurrent())setter(previous=>snapshotCurrent()?(typeof next==='function'?next(previous):next):previous);};
 const frame=feature=>{if(!snapshotCurrent())return;localState(setView,previous=>({...previous,center:(feature.start+feature.end)/2,span:Math.max(36,(feature.end-feature.start)*1.4),camera:null}));};
 const select=(feature,{zoom=false}={})=>{if(!snapshotCurrent())return;localState(setSelected,feature);if(Number.isFinite(feature.start)&&Number.isFinite(feature.end))localState(setRange,{start:Math.max(0,feature.start-inspection.state.start),end:Math.min(inspection.state.sequence.length,feature.end-inspection.state.start)});if(zoom)frame(feature);};
 const exact=coordinate=>{if(!snapshotCurrent()||!Number.isFinite(coordinate)||coordinate<inspection.state.start||coordinate>=inspection.state.start+inspection.state.sequence.length)return;localState(setView,previous=>({...previous,center:coordinate,span:36,sceneLevel:'sequence',camera:null}));};
 const zoom=factor=>{if(!snapshotCurrent())return;localState(setView,previous=>({...previous,span:Math.max(12,Math.min(Math.max(36,inspection.state.sequence.length*2),previous.span*factor)),camera:null}));};
 const closeSnapshot=()=>{if(committedOwner.current===navigationOwner&&preferences.scopeCurrent())onClose();};
 return <NavigationViewAdmissionContext.Provider value={snapshotWheelContext}><div className="modal-backdrop" onKeyDown={keydown}>
  <section ref={dialog} className="modal run-snapshot-inspection" role="dialog" aria-modal="true" aria-label="Original run snapshot" style={{width:'min(1100px,96vw)',maxHeight:'92vh'}}>
   <header className="panel-header"><h2>Original run snapshot — read only</h2><button ref={close} onClick={closeSnapshot} aria-label="Close original run snapshot">Close</button></header>
   <p>Run {inspection.identity.runId} · {inspection.identity.module} · revision {inspection.identity.revision??'unknown legacy revision'}</p>
   <p>{inspection.state.genome} / {inspection.state.chrom} · original {inspection.identity.coordinateDomain} {inspection.target.end0>inspection.target.start0?`bases ${inspection.target.start0+1}–${inspection.target.end0}`:`boundary ${coordinateBoundaryDescription(inspection.target.start0)}`}.</p>
   <details><summary>Native snapshot coordinates</summary><p>original {inspection.identity.coordinateDomain} coordinates {inspection.target.start0}–{inspection.target.end0} (zero-based, half-open).</p></details>
   <p role="status">Original recorded sequence and results only. This is not the current working DNA or inferred reference context. Your working construct, draft and history are unchanged.</p>
   <div><button onClick={()=>{localState(setView,inspection.view);localState(setSelected,inspection.selectedFeature);localState(setRange,inspection.selectedRange);}}>Frame original result</button><button onClick={()=>zoom(.7)}>Zoom in snapshot</button><button onClick={()=>zoom(1.4)}>Zoom out snapshot</button><button onClick={()=>localState(setView,previous=>({...previous,camera:null}))}>Reset snapshot view</button><button onClick={()=>localState(setStrand,previous=>previous==='+'?'-':'+')}>Snapshot strand {strand}</button><button aria-expanded={tracksOpen} onClick={()=>localState(setTracksOpen,value=>!value)}>Snapshot 2D tracks</button></div>
   {navigationNotice&&<p role="status">{navigationNotice}</p>}
   <div ref={sceneElement} tabIndex={0} role="region" aria-label="Original snapshot 3D genome viewport" aria-describedby={hintId} onPointerMoveCapture={event=>{pointer.current=event.target?.tagName==='CANVAS'?{owner:navigationOwner,x:event.clientX,y:event.clientY}:null;}} onPointerLeave={()=>{pointer.current=null;}} className="scene snapshot-scene" data-scene-popup-root="snapshot" style={{height:'min(52vh,480px)',minHeight:250,position:'relative'}}>
    <p id={hintId} className="snapshot-navigation-hint">Focus this snapshot for arrow-key pan and zoom. Its controls never move the working view.</p><SnapshotSceneBoundary><Suspense fallback={<p>Loading original snapshot 3D…</p>}><GenomeScene wheelNavigation={snapshotWheel} navigationPreferences={preferences} registerViewerProjection={snapshotNavigation.registerProjection} viewerNavigationOwner={navigationOwner} onPinchView={applySnapshotView} workspaceId={`snapshot:${inspection.identity.workspaceId}:${inspection.identity.runId}`} state={inspection.state} data={inspection.data} view={view} chromosomes={[]} sceneLevel="sequence" interactionMode="inspect" strand={strand} readOnly selectedFeature={selected} selectedRange={range} peers={[]} onSelect={select} onRequestExact={exact} onInspect={select} onHover={noop} onRange={next=>localState(setRange,next)} onFocusRecord={frame} onNavigate={(center,span)=>localState(setView,previous=>({...previous,center,span,camera:null}))} onCameraChange={camera=>applySnapshotView({camera})} onGenomicPan={(delta,camera)=>applySnapshotView(previous=>({center:previous.center+delta,span:previous.span,camera}))} onKeepConventional={()=>localState(setTracksOpen,true)}/></Suspense></SnapshotSceneBoundary>
   </div>
   {tracksOpen&&<SequenceTracks workspaceId={`snapshot:${inspection.identity.workspaceId}:${inspection.identity.runId}`} historyIndex={inspection.identity.revision??null} readOnly strand={strand} sequenceLabel="Original run DNA" state={inspection.state} data={inspection.data} view={view} onSelect={select} onHover={noop} onRange={setRange} selectedRange={range} peers={[]} onZoom={zoom} onNavigateView={applySnapshotView}/>}
   <SnapshotRecordList presentationOwner={navigationOwner} inspection={inspection} onSelect={select}/>
   {!inspection.data.tracks.length&&<p>No validated spatial result records are available for this output. The declared original source interval is highlighted; it is not a reconstructed result geometry.</p>}
  </section>
 </div></NavigationViewAdmissionContext.Provider>;
}
