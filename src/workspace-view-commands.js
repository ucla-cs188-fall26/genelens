import {splitPresentation} from '../shared/layout-preferences.js';
import {localSelectionZoomAnchor} from '../shared/selection-state.js';
import {boundGenomicPinchView} from '../shared/genomic-pinch.js';

// Fresh snapshots, existing refs and scheduling owners; no hooks or resources.
export function createWorkspaceViewCommands({work,user,workRef,statusIdentity,loadGeneration,readCommittedDraftAcceptance,historyIndex,readOnlyProject,chromosomes,state,range,selected,shownView,viewRef,viewDirty,viewFrame,viewTimer,gestureSamples,navigationPreviewRef,setPresentation,setView,setReplayView,action,navigate,fail}){
  const customBounds=view=>{
    const span=Math.max(12,Math.min(4e9,view.span)),padding=Math.min(span,state.sequence.length)/2;
    return {span,center:Math.max(state.start+padding,Math.min(state.start+state.sequence.length-padding,view.center))};
  };
  function updateView(p) {
    if (historyIndex !== null) return;
    const [local,shared] = splitPresentation(p);
    if (Object.keys(local).length) setPresentation(local);
    p = shared;
    if (!Object.keys(p).length) return;
    const v = { ...viewRef.current, ...p };
    if(state.genome==='custom')Object.assign(v,customBounds(v));
    if (readOnlyProject) {
      if (navigationPreviewRef.current) viewDirty.current = true;
      viewRef.current = v; setView(v); return;
    }
    if (p.sceneLevel && p.sceneLevel !== viewRef.current.sceneLevel) v.camera = null;
    const chr = chromosomes.find((c) => c.name === state.chrom);
    v.span = Math.max(12, Math.min(4e9, v.span));
    v.center = state.genome==='custom'?customBounds(v).center:Math.max(
      v.span / 2,
      Math.min(
        chr?.size ? Math.max(v.span / 2, chr.size - v.span / 2) : 1e12,
        v.center,
      ),
    );
    const sampleTime=Date.now();
    if(!gestureSamples.current.length)gestureSamples.current.push({time:sampleTime-1,center:viewRef.current.center,span:viewRef.current.span,rotation:viewRef.current.rotation});
    viewRef.current = v;
    viewDirty.current = true;
    if (!viewFrame.current) viewFrame.current = requestAnimationFrame(() => { viewFrame.current = null; setView(viewRef.current); });
    gestureSamples.current.push({ time: sampleTime, center: v.center, span: v.span, rotation: v.rotation });
    clearTimeout(viewTimer.current);
    const flush = () => {
      const samples = gestureSamples.current;
      gestureSamples.current = [];
      if (samples.length) action("view", { ...v, samples }).catch(() => {});
    };
    // Flush full chunks instead of dropping any samples during long wheel gestures.
    if (gestureSamples.current.length === 256) flush();
    else viewTimer.current = setTimeout(flush, 350);
  }
  function zoom(factor, anchorCoordinate) {
    if(!Number.isFinite(anchorCoordinate))anchorCoordinate=localSelectionZoomAnchor(state,range,selected);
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
  function pinchView({span,center}){
                            const size=state.genome==='custom'?state.sequence.length:chromosomes.find(c=>c.name===state.chrom)?.size;
                            const bounded=state.genome==='custom'?([span,center].every(Number.isFinite)?customBounds({span,center}):null):boundGenomicPinchView({span,center},{start:0,end:size||1e12});if(!bounded)return;
                            const next={...bounded,sceneLevel:bounded.span>=5e6?size&&bounded.span>size*1.05?'genome':'chromosome':'sequence'};
                            if(historyIndex!==null)setReplayView({...shownView,...next});else updateView(next);
                          }
  async function pinchChromosome(c,center){
                            if(state.genome==='custom'){
                              if(c.name!==state.chrom||!Number.isFinite(center))return;
                              const next={...customBounds({span:Math.max(12,Math.min(state.sequence.length,100000)),center:state.start+center}),sceneLevel:'sequence'};
                              if(historyIndex!==null)setReplayView({...shownView,...next});else updateView(next);
                              return;
                            }
                            const span=Math.min(c.size,100000),start=Math.max(0,Math.min(c.size-span,Math.floor(center-span/2)));
                            if(historyIndex!==null){if(c.name===state.chrom)setReplayView({...shownView,center:start+span/2,span,sceneLevel:'sequence'});return;}
                            const workspaceId=work?.id,actor=user?.id;let generation=loadGeneration.current;
                            try{const pending=navigate({chrom:c.name,start,end:start+span});generation=loadGeneration.current;await pending;}catch(error){if(workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&readCommittedDraftAcceptance()?.historyIndex===historyIndex)fail(error.message);}
                          }
  return {updateView,zoom,resetHeadOn,panGenome,pinchView,pinchChromosome};
}
