import {referenceExcerpt} from '../shared/sequence-navigation.js';
import {reverseComplement} from '../shared/model.js';
import {referenceStreamPublicationReceiver} from './reference-stream-presentation-receiver.js';

const textOwners=new WeakMap();
const retired=()=>new DOMException('Reference preview retired.','AbortError');

// Exact original P membership only. The preview-specific source loan prepays
// its fixed200-base excerpt/complement and labels BEFORE either is constructed.
export async function prepareReferenceStreamPreviewControl(source,{center,span,strand='+'},{signal}={}){
 const cell=source?.cell,receiver=referenceStreamPublicationReceiver(cell);
 if(!receiver||receiver!==source.receiver||!Number.isFinite(center)||!Number.isFinite(span)||!['+','-'].includes(strand))throw retired();
 const sourceRetirement=receiver.retirementSignal(cell);if(!sourceRetirement)throw retired();
 const lifetime=signal?AbortSignal.any([signal,sourceRetirement]):sourceRetirement;
 const pending=receiver.preparePreview(cell,Symbol('reference preview'),{signal:lifetime});source=null;
 let loan=await pending;
 try{
  if(signal?.aborted||!loan.isCurrent())throw retired();
  let region=loan.value,excerpt=referenceExcerpt(region,{center,span});
  if(!excerpt){region=null;return null;}
  let label=`${region.genome} ${region.chrom}:${(excerpt.start+1).toLocaleString()}–${excerpt.end.toLocaleString()} · ${strand} strand · Read-only${excerpt.excerpt?' · 200 bp excerpt centered on view':''}`;
  let text=strand==='-'?reverseComplement(excerpt.sequence):excerpt.sequence;
  region=null;excerpt=null;
  let held=loan,attachment=null,active=true;loan=null;
  const current=()=>active&&held?.isCurrent()===true;
  function clear(own){
   let clean=true;
   for(const [reference,property] of own.nodes){
    const node=reference.deref();if(!node||textOwners.get(node)!==own)continue;
    try{node[property]='';textOwners.delete(node);}catch{clean=false;}
   }
   if(clean&&attachment===own)attachment=null;
   return clean;
  }
  function release(){
   active=false;
   if(attachment&&!clear(attachment))return false;
   label=null;text=null;
   const own=held;held=null;if(own){own.retirementSignal?.removeEventListener('abort',release);own.release();}
   return true;
  }
  const control=Object.freeze({isCurrent:current,release,attach(labelNode,textareaNode){
   if(!current()||attachment)return undefined;
   const own={nodes:[[new WeakRef(labelNode),'textContent'],[new WeakRef(textareaNode),'value']]};attachment=own;
   // Track ownership BEFORE a setter can partially write and throw. Late A
   // cleanup never clears a node whose ownership has transferred to B.
   textOwners.set(labelNode,own);textOwners.set(textareaNode,own);
   try{labelNode.textContent=label;textareaNode.value=text;}catch(error){release();throw error;}
   // This is a DOM attachment ACK, not retirement of the producer's separately
   // owned text/source loan. StrictMode may attach again after this exact clear.
   // The producing hook explicitly release()s on replacement/unmount; that
   // operation also clears any still-mounted DOM before refunding the loan.
   return()=>{clear(own);};
  }});
  held.retirementSignal?.addEventListener('abort',release,{once:true});
  if(!current()){release();throw retired();}
  return control;
 }finally{loan?.release();}
}
