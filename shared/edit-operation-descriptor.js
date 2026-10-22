import {IUPAC_COMPLEMENT} from './coordinate-model.js';
import {JOURNAL_LIMITS} from './recovery-journal-limits.js';

export const EDIT_CONTEXT_BASES=16;
const DNA=/^[ACGTRYSWKMBDHVN]*$/;
const text=value=>typeof value==='string'&&value.length>0;
const reverse=sequence=>[...sequence].reverse().map(base=>IUPAC_COMPLEMENT[base]).join('');
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
function copy(value){
 const encoded=JSON.stringify(value,(_,item)=>{
  if(item===undefined||typeof item==='number'&&!Number.isFinite(item)||['function','symbol','bigint'].includes(typeof item))throw Error('Edit descriptor requires finite JSON evidence.');
  return item;
 });
 if(new TextEncoder().encode(encoded).length>JOURNAL_LIMITS.bytes)throw Error('Edit descriptor exceeds the existing recovery metadata budget.');
 return JSON.parse(encoded);
}

/** Inputs are already canonical exact splice evidence, never text to normalize
 * or a comparison from which to guess an operation. This is not an ACK validator. */
export function createEditDescriptor({operationId,transactionId=null,actorId,workspaceId,source,baseline,beforeSequence,splice,strand,draftGeneration,mapping=null}){
 if(!text(operationId)||!text(actorId)||!text(workspaceId)||transactionId!==null&&!text(transactionId))throw Error('Exact edit operation and owner identity are required.');
 if(!source||!text(source.genome)||!text(source.chrom)||!Number.isSafeInteger(source.start)||source.start<0)throw Error('Exact working source identity is required.');
 if(!baseline||!Number.isSafeInteger(baseline.acknowledgedRevision)||baseline.acknowledgedRevision<0||!text(baseline.sequenceRevision))throw Error('Exact acknowledged baseline and working sequence revision are required.');
 if(!Number.isSafeInteger(draftGeneration)||draftGeneration<0||!['+','-'].includes(strand))throw Error('Exact draft generation and display strand are required.');
 if(typeof beforeSequence!=='string'||!DNA.test(beforeSequence)||beforeSequence.length>100000||!splice||!Number.isSafeInteger(splice.start)||!Number.isSafeInteger(splice.end)||splice.start<0||splice.end<splice.start||splice.end>beforeSequence.length||typeof splice.sequence!=='string'||!DNA.test(splice.sequence))throw Error('Use an exact valid canonical DNA splice; invalid raw text must remain in its correction surface.');
 const {start,end,sequence:inserted}=splice,removed=beforeSequence.slice(start,end),lengthDelta=inserted.length-removed.length;
 if(!Number.isSafeInteger(source.start+beforeSequence.length)||!Number.isSafeInteger(source.start+beforeSequence.length+lengthDelta))throw Error('Working coordinate labels exceed safe integer bounds.');
 if(beforeSequence.length+lengthDelta>100000)throw Error('Sequence limit is 100,000 bases.');
 if(start===end&&!inserted.length)throw Error('An empty boundary request is not an edit operation.');
 const provenance=mapping===null?{status:'unavailable',reason:'Mapping provenance was not supplied.'}:copy(mapping);
 if(!['mapped','unavailable'].includes(provenance.status)||provenance.status==='mapped'&&(provenance.beforeRevision!==baseline.sequenceRevision||!text(provenance.afterRevision)||!provenance.provenance)||provenance.status==='unavailable'&&!text(provenance.reason))throw Error('Mapping provenance must be explicit and match the working baseline, not inferred.');
 return freeze(copy({schema:'biolens-edit-descriptor/1',operationId,transactionId,actorId,workspaceId,source:copy(source),baseline:copy(baseline),target:{domain:'working',start,end},removed,inserted,lengthDelta,beforeLength:beforeSequence.length,afterLength:beforeSequence.length+lengthDelta,draftGeneration,mapping:provenance,display:{strand,removed:strand==='-'?reverse(removed):removed,inserted:strand==='-'?reverse(inserted):inserted},context:{left:beforeSequence.slice(Math.max(0,start-EDIT_CONTEXT_BASES),start),right:beforeSequence.slice(end,end+EDIT_CONTEXT_BASES)},persistence:{state:'local-change'}}));
}

/** Status publication is separate from mutation/durability authority. A future
 * transport adapter must prove Saved from the original canonical ACK. */
export function withEditStatus(descriptor,state){
 if(state==='saved')throw Error('Saved requires exact canonical acknowledgment proof; local status cannot manufacture it.');
 if(!['local-change','saving','sync-paused','outcome-unconfirmed','conflict'].includes(state))throw Error('Unsupported local edit persistence state.');
 return freeze({...descriptor,persistence:{state}});
}

const snippet=sequence=>sequence.length<=16?sequence:`${sequence.slice(0,16)}… (${sequence.length} bases)`;
export function describeEdit(descriptor){
 const {start,end}=descriptor.target,origin=descriptor.source.start,strand=descriptor.display.strand;
 const range=end-start===1?`working base ${origin+start+1}`:`working bases ${origin+start+1}–${origin+end}`;
 let change;
 if(start===end){
  const boundary=descriptor.beforeLength===0?`in empty working sequence at origin ${origin}`:start===0?`before working base ${origin+1}`:start===descriptor.beforeLength?`after working base ${origin+start}`:`between working bases ${origin+start} and ${origin+start+1}`;
  change=`Insert ${snippet(descriptor.display.inserted)} ${boundary}`;
 }else if(!descriptor.inserted.length)change=`Delete ${range}`;
 else change=`Replace ${range} ${snippet(descriptor.display.removed)} → ${snippet(descriptor.display.inserted)}`;
 const delta=descriptor.lengthDelta===0?'length unchanged':`${descriptor.lengthDelta>0?'plus':'minus'} ${Math.abs(descriptor.lengthDelta)} ${Math.abs(descriptor.lengthDelta)===1?'base':'bases'}`;
 return `${change} · ${strand} display · ${delta}`;
}

/** Coordinate labels are working coordinates, never invented reference mapping.
 * Full changed strings remain exact; only surrounding context is bounded. */
export function editComparison(descriptor){
 const minus=descriptor.display.strand==='-',left=minus?reverse(descriptor.context.right):descriptor.context.left,right=minus?reverse(descriptor.context.left):descriptor.context.right,start=descriptor.source.start+descriptor.target.start;
 return freeze({strand:descriptor.display.strand,coordinateDomain:'working',before:{left,changed:descriptor.display.removed,right,workingInterval:{start,end:descriptor.source.start+descriptor.target.end}},after:{left,changed:descriptor.display.inserted,right,workingInterval:{start,end:start+descriptor.inserted.length}}});
}
