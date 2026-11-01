import {resolveSceneLevel} from '../shared/scene-level.js';
import {splitPresentation} from '../shared/layout-preferences.js';
import {localSelectionZoomAnchor} from '../shared/selection-state.js';
import {boundGenomicPinchView} from '../shared/genomic-pinch.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';

// Fresh snapshots, existing refs and scheduling owners; no hooks or resources.
export function createWorkspaceViewCommands({work,user,workRef,statusIdentity,loadGeneration,readCommittedDraftAcceptance,isCurrentInteraction=()=>true,onStrandIntent=()=>{},onViewIntent=()=>{},historyIndex,readOnlyProject,chromosomes,state,range,selected,shownView,viewRef,viewDirty,viewFrame,viewTimer,gestureSamples,navigationPreviewRef,displayedNavigationPreview,setPresentation,setView,setReplayView,action,navigate,fail}){
  const workspaceId=work?.id,actor=user?.id,generation=loadGeneration.current,source=work?.state,revision=work?.revision,headId=work?.events?.at(-1)?.id??null;
  const viewer=work?.owner!==actor&&work?.roles?.[actor]==='viewer';
  const expected=source&&{genome:source.genome,chrom:source.chrom,start:source.start,sequence:source.sequence,revision:source.sequenceRevision?.id,sourceVersion:declaredSourceVersion(source)};
  const previewOwner=displayedNavigationPreview===undefined?navigationPreviewRef.current:displayedNavigationPreview;
  let flushGeneration=0;
  const observeView=(next,previous)=>{try{onViewIntent(next,previous);}catch{/* Diagnostics cannot interrupt navigation. */}};
  const owns=()=>{
    const current=workRef.current,dna=current?.state;
    return !!workspaceId&&!!actor&&current?.id===workspaceId&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&readCommittedDraftAcceptance()?.historyIndex===historyIndex&&(current.owner!==actor&&current.roles?.[actor]==='viewer')===viewer&&!!expected&&dna?.genome===expected.genome&&dna.chrom===expected.chrom&&dna.start===expected.start&&dna.sequence===expected.sequence&&dna.sequenceRevision?.id===expected.revision&&declaredSourceVersion(dna)===expected.sourceVersion&&Number.isInteger(revision)&&current.revision>=revision&&Array.isArray(current.events)&&(current.events[revision-1]?.id??null)===headId&&!current.events.slice(revision).some(event=>['edit','batch','load','restore'].includes(event.type));
  };
  const customBounds=view=>{
    const span=Math.max(12,Math.min(4e9,view.span)),padding=Math.min(span,state.sequence.length)/2;
    return {span,center:Math.max(state.start+padding,Math.min(state.start+state.sequence.length-padding,view.center))};
  };
  function updateView(p,{frameCoalesced=false}={}) {
    if (historyIndex !== null||!owns()) return;
    const preview=navigationPreviewRef.current;
    if(preview&&(displayedNavigationPreview!==undefined||!readOnlyProject)&&(preview!==previewOwner||preview.workspaceId!==workspaceId||preview.generation!==generation))return;
    const [local,shared] = splitPresentation(p);
    if (Object.keys(local).length) setPresentation(local);
    p = shared;
    if (!Object.keys(p).length) return;
    const v = { ...viewRef.current, ...p };
    if(state.genome==='custom')Object.assign(v,customBounds(v));
    if (readOnlyProject) {
      if(Object.keys(v).every(key=>Object.is(v[key],viewRef.current[key])))return;
      if(['+','-'].includes(p.strand)&&p.strand!==(viewRef.current.strand||'+'))onStrandIntent(p.strand);
      if(preview){
        clearTimeout(viewTimer.current);viewTimer.current=null;
        if(viewFrame.current){cancelAnimationFrame(viewFrame.current);viewFrame.current=null;}
        gestureSamples.current=[];viewDirty.current=true;
      }
      observeView(v,viewRef.current);viewRef.current = v; setView(v); return;
    }
    if (p.sceneLevel && resolveSceneLevel(v) !== resolveSceneLevel(viewRef.current)) v.camera = null;
    const chr = chromosomes.find((c) => c.name === state.chrom);
    v.span = Math.max(12, Math.min(4e9, v.span));
    v.center = state.genome==='custom'?customBounds(v).center:Math.max(
      v.span / 2,
      Math.min(
        chr?.size ? Math.max(v.span / 2, chr.size - v.span / 2) : 1e12,
        v.center,
      ),
    );
    if(Object.keys(v).every(key=>Object.is(v[key],viewRef.current[key])))return;
    if(['+','-'].includes(p.strand)&&p.strand!==(viewRef.current.strand||'+'))onStrandIntent(p.strand);
    if(preview){
      // Camera intent belongs to this exact displayed target, not the old
      // canonical head. Original finishNavigation drains it after acceptance.
      clearTimeout(viewTimer.current);viewTimer.current=null;
      if(viewFrame.current){cancelAnimationFrame(viewFrame.current);viewFrame.current=null;}
      gestureSamples.current=[];viewDirty.current=true;
      observeView(v,viewRef.current);viewRef.current=v;setView(v);return;
    }
    const sampleTime=Date.now();
    if(!gestureSamples.current.length)gestureSamples.current.push({time:sampleTime-1,center:viewRef.current.center,span:viewRef.current.span,rotation:viewRef.current.rotation});
    observeView(v,viewRef.current);viewRef.current = v;
    viewDirty.current = true;
    // Keyboard repeats have already been combined by the owned keyboard RAF.
    // Publish that frame directly instead of adding a second frame of latency.
    if(frameCoalesced){
      if(viewFrame.current){cancelAnimationFrame(viewFrame.current);viewFrame.current=null;}
      setView(v);
    }else if (!viewFrame.current) viewFrame.current = requestAnimationFrame(() => { viewFrame.current = null; setView(viewRef.current); });
    gestureSamples.current.push({ time: sampleTime, center: v.center, span: v.span, rotation: v.rotation });
    clearTimeout(viewTimer.current);
    const serial=++flushGeneration;
    const flush = () => {
      // A canceled timer may already be queued. Never take another owner's
      // samples or invoke an old closure against its now-current workspace.
      if(!owns()||serial!==flushGeneration)return;
      const samples = gestureSamples.current;
      gestureSamples.current = [];
      if (samples.length) action("view", { ...v, samples }).catch(() => {});
    };
    // Flush full chunks instead of dropping any samples during long wheel gestures.
    if (gestureSamples.current.length === 256) flush();
    else {const timer=setTimeout(()=>{if(viewTimer.current!==timer||!owns()||serial!==flushGeneration)return;viewTimer.current=null;flush();},350);viewTimer.current=timer;}
  }
  function zoom(factor, anchorCoordinate) {
    if(!Number.isFinite(anchorCoordinate))anchorCoordinate=localSelectionZoomAnchor(state,range,selected,viewRef.current);
    const span = viewRef.current.span * factor;
    const center = Number.isFinite(anchorCoordinate)
      ? anchorCoordinate + (viewRef.current.center - anchorCoordinate) * factor
      : viewRef.current.center;
    const size = state.genome==='custom'?state.sequence.length:chromosomes.find(c => c.name === state.chrom)?.size;
    updateView({ span, center, sceneLevel: span >= 5e6 ? size && span > size * 1.05 ? "genome" : "chromosome" : "sequence" });
  }
  function resetHeadOn() {
    updateView({camera:null,rotation:0});
  }
  function panGenome(delta, camera) {
                            const current = viewRef.current;
                            const center = state.genome === "custom"
                              ? Math.max(state.start + Math.min(current.span, state.sequence.length) / 2,
                                Math.min(state.start + state.sequence.length - Math.min(current.span, state.sequence.length) / 2, current.center + delta))
                              : current.center + delta;
                            updateView({ center, camera });
                          }
  function pinchView({span,center,camera},options={}){
                            if(!owns())return;
                            const size=state.genome==='custom'?state.sequence.length:chromosomes.find(c=>c.name===state.chrom)?.size;
                            const bounded=state.genome==='custom'?([span,center].every(Number.isFinite)?customBounds({span,center}):null):boundGenomicPinchView({span,center},{start:0,end:size||1e12});if(!bounded)return;
                            const next={...bounded,...(camera!==undefined?{camera}:{}),sceneLevel:options.preserveSceneLevel?resolveSceneLevel(shownView):bounded.span>=5e6?size&&bounded.span>size*1.05?'genome':'chromosome':'sequence'};
                            if(historyIndex!==null)setReplayView({...shownView,...next});else updateView(next,{frameCoalesced:options.frameCoalesced===true});
                          }
  async function pinchChromosome(c,center){
                            if(!owns())return;
                            if(state.genome==='custom'){
                              if(c.name!==state.chrom||!Number.isFinite(center))return;
                              const next={...customBounds({span:Math.max(12,Math.min(state.sequence.length,100000)),center:state.start+center}),sceneLevel:'sequence'};
                              if(historyIndex!==null)setReplayView({...shownView,...next});else updateView(next);
                              return;
                            }
                            const span=Math.min(c.size,100000),start=Math.max(0,Math.min(c.size-span,Math.floor(center-span/2)));
                            if(historyIndex!==null){if(c.name===state.chrom)setReplayView({...shownView,center:start+span/2,span,sceneLevel:'sequence'});return;}
                            const workspaceId=work?.id,actor=user?.id;let generation=loadGeneration.current;
                            try{const pending=navigate({chrom:c.name,start,end:start+span});generation=loadGeneration.current;await pending;}catch(error){if(isCurrentInteraction()&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&readCommittedDraftAcceptance()?.historyIndex===historyIndex)fail(error.message);}
                          }
  return {updateView,zoom,resetHeadOn,panGenome,pinchView,pinchChromosome};
}
