import {referenceViewportRegion} from './reference-viewport-region.js';
import {referenceSequenceCoverageSharesSource,retainReferencePresentationRootBacking,retainReferenceCoverageStreamBacking,retainReferenceCoverageChildBacking,retainReferenceCoveragePreviewBacking,prepareReferenceStreamReceiverControl,referenceStreamReceiverMatches} from './reference-sequence-store.js';
const owners=new WeakMap(),roots=new WeakMap();
// A retired App token may remain in React/DOM bookkeeping. Its header owns
// only this clearable field cell, never the biological record. The fixed
// original 18-field expression and accessor bookkeeping fit the preadmitted
// root control envelope; borrowed scientific graphs are never traversed.
function headerView(cell,keys){const descriptors={};for(const key of keys)descriptors[key]={enumerable:true,get(){const owner=cell.owner?.deref();if(!owner?.headerCurrent())return undefined;return cell.value?.[key];}};return Object.freeze(Object.defineProperties({},descriptors));}
const retired=()=>new DOMException('Reference stream presentation retired.','AbortError');

// The actual source-intent region expression from useReferenceViewport. Optional
// context has its own origin; this constructor neither accepts nor substitutes it.
export async function prepareReferenceStreamPresentation(coverage,{signal}={}){
 let backing;
 try{
  const pending=retainReferencePresentationRootBacking(coverage,{signal});
  backing=await pending;
  if(signal?.aborted||!backing.isCurrent())throw retired();
  // The root-only twelve-alias control was prepaid in the accepted backing.
  const retirement=new AbortController();
  const coverageReference=new WeakRef(coverage);
  let region=referenceViewportRegion(coverage,{genome:coverage.source.assembly,chrom:coverage.chrom,governed:true});
  // The source-intent constructor owns only this header and these two new
  // arrays. Admission is complete; do not recurse into the borrowed coverage.
  Object.freeze(region.tracks);Object.freeze(region.warnings);Object.freeze(region);
  const metadataCell={value:Object.freeze({...region,sequence:undefined,referenceCoverage:undefined}),owner:null};
  let metadata=headerView(metadataCell,Object.keys(metadataCell.value));
  coverage=null;
  const record={body:region,metadata,backing,permission:true,closed:false,republisher:null,root:true,references:3,metadataReferences:0,slots:{app:{owner:null,lease:null,live:true},scene:{owner:null,lease:null,live:true}}};backing=null;metadata=null;
  metadataCell.owner=new WeakRef(record);
  const retire=()=>{if(!record.permission)return;record.permission=false;retirement.abort(retired());};
  const current=()=>{if(!record.permission)return false;if(record.backing?.isCurrent())return true;retire();return false;};
  const metadataCurrent=()=>!record.closed&&record.metadataReferences>0&&record.republisher?.deref()?.isCurrent()===true;
  record.headerCurrent=()=>record.metadataReferences>0&&(current()||metadataCurrent());
  const requestBody=()=>metadataCurrent()&&record.republisher.deref().request();
  const finish=()=>{if(record.references||record.metadataReferences)return;metadataCell.value=null;record.metadata=null;record.republisher?.deref()?.retire();record.republisher=null;const held=record.backing;record.backing=null;retire();held.release();};
  const drop=()=>{if(--record.references)return;record.body=null;record.republisher?.deref()?.idle();record.backing.releaseBody();retire();finish();};
  const captureMetadata=owner=>{
   const slot=record.slots.app;if(!current()||!slot.live||typeof owner!=='symbol'||slot.owner)return null;
   slot.owner=owner;record.metadataReferences++;let bodyLive=true;
   const retireBody=()=>{if(!bodyLive)return;bodyLive=false;drop();};
   slot.lease=Object.freeze({retirementSignal:retirement.signal,get value(){return slot.live&&(current()||metadataCurrent())?record.metadata:null;},isCurrent:()=>slot.live&&(current()||metadataCurrent()),retireBody,release(){if(!slot.live)return;slot.live=false;slot.lease=null;slot.owner=null;retireBody();record.metadataReferences--;if(!record.metadataReferences)metadataCell.value=null;finish();}});
   return slot.lease;
  };
  const capture=(kind,owner)=>{
   const slot=record.slots[kind];if(!current()||!slot?.live||typeof owner!=='symbol')return null;
   if(slot.owner)return slot.owner===owner?slot.lease:null;
   slot.owner=owner;
   slot.lease=Object.freeze({retirementSignal:retirement.signal,...(kind==='scene'?{prepareRenderControl:options=>record.backing?.prepareRenderControl(options)??Promise.reject(retired())}:{}),get value(){return slot.live&&current()?record.body:null;},isCurrent:()=>slot.live&&current(),release(){if(!slot.live)return;slot.live=false;slot.lease=null;slot.owner=null;drop();}});
   return slot.lease;
  };
  const acknowledgeUnused=kind=>{const slot=record.slots[kind];if(!slot?.live||slot.owner)return false;slot.live=false;drop();return true;};
    const replacements=new Map();
  async function prepareCapture(kind,owner,{signal}={}){
   if(!['scene','child','preview'].includes(kind)||typeof owner!=='symbol'||signal?.aborted||!current())throw retired();
   const initial=capture(kind,owner);if(initial)return initial;
   const existing=replacements.get(owner);if(existing){if(existing.kind!==kind)throw retired();return existing.promise;}
   const original=coverageReference.deref();if(!original)throw retired();
   // Original snapshot limits prepay/bound pending loans; each accepted wrapper
   // has its own128-alias grant. Retain exact region before any source wait.
   record.references++;const entry={promise:null,kind};replacements.set(owner,entry);
   const pending=(kind==='preview'?retainReferenceCoveragePreviewBacking:kind==='child'?retainReferenceCoverageChildBacking:retainReferenceCoverageStreamBacking)(original,{signal});
   entry.promise=(async()=>{let borrowed,accepted=false;
    try{
     borrowed=await pending;if(signal?.aborted||!current())throw retired();
     let held=borrowed;borrowed=null;
     const output=Object.freeze({retirementSignal:retirement.signal,...(kind==='scene'?{prepareRenderControl:options=>held?.prepareRenderControl(options)??Promise.reject(retired())}:{}),get value(){return held&&current()?record.body:null;},isCurrent:()=>!!held&&current(),release(){if(!held)return;const own=held;held=null;if(replacements.get(owner)===entry)replacements.delete(owner);own.release();drop();}});
     accepted=true;return output;
    }finally{borrowed?.release();if(!accepted){if(replacements.get(owner)===entry)replacements.delete(owner);drop();}}
   })();return entry.promise;
  }
  const descriptor=Object.freeze({matchesPendingCoverage:coverage=>current()&&referenceSequenceCoverageSharesSource(coverageReference.deref(),coverage)&&record.body.start<coverage.end&&record.body.end>coverage.start,retirementSignal:retirement.signal,isCurrent:current,metadataCurrent,requestBody,capture,captureMetadata,prepareCapture,acknowledgeUnused,hasRoot:()=>record.root,readPreparedRoot:()=>record.root&&current()?record.body:null,matchesControl:control=>referenceStreamReceiverMatches(control,coverageReference.deref()),prepareControl:options=>prepareReferenceStreamReceiverControl(coverageReference.deref(),options)});owners.set(region,descriptor);
  let rootValue=region;region=null;
  const root=Object.freeze({retirementSignal:retirement.signal,get value(){return rootValue&&current()?rootValue:null;},isCurrent:current,capture,
   prepareProducerControl:options=>record.root&&current()?record.backing.prepareProducerControl(options):Promise.reject(retired()),
   ownsProducerControl:value=>!!record.backing?.ownsProducerControl(value),
   bindRepublisher(control,grant){if(!record.root||!current()||!record.backing.ownsProducerControl(grant)||typeof control?.request!=='function'||typeof control?.isCurrent!=='function')throw retired();record.republisher=new WeakRef(control);},
   completePublication(){if(!record.root||!current())return false;record.root=false;rootValue=null;drop();record.slots.app.lease?.retireBody?.();return true;},
   release(){record.closed=true;retire();rootValue=null;if(record.root){record.root=false;drop();}},
   abandon(){record.closed=true;retire();rootValue=null;if(record.root){record.root=false;drop();}acknowledgeUnused('app');acknowledgeUnused('scene');},
   acknowledgeUnused});
  roots.set(root,descriptor);return root;
 }finally{coverage=null;backing?.release();}
}
export function readReferenceStreamPresentation(value){return value&&typeof value==='object'?owners.get(value)??null:null;}


export function readReferenceStreamPresentationRoot(root){return root&&typeof root==='object'?roots.get(root)??null:null;}
