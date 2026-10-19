import {inputHash,canonicalInput} from './analysis-run.js';
import {reverseComplement} from './model.js';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {checkJSONDepth} from './json-depth-bound.js';
import {editorDraftHash} from './editor-draft-hash.js';

export const EDITOR_DRAFT_SCHEMA='biolens-editor-draft/2';
export const EDITOR_DRAFT_LIMITS=Object.freeze({bases:100000,operations:1000,serializedCharacters:2000000,reconstructedCharacters:20000000,metadataDepth:32,metadataNodes:50000});
const display=(sequence,strand)=>strand==='-'?reverseComplement(sequence):sequence;
const validDNA=value=>typeof value==='string'&&value.length<=EDITOR_DRAFT_LIMITS.bases&&/^[ACGTRYSWKMBDHVN]*$/i.test(value);
function validSource(source){return source&&typeof source==='object'&&!Array.isArray(source)&&['genome','chrom'].every(key=>typeof source[key]==='string'&&source[key].length>0&&source[key].length<=256&&!/[\u0000-\u001f]/.test(source[key]))&&Number.isSafeInteger(source.start)&&source.start>=0;}
function checkpoints(journal,{compact=false}={}){
  if(!journal||!validDNA(journal.baseSequence)||!validSource(journal.source)||!Number.isSafeInteger(journal.baseRevision)||journal.baseRevision<0||!Array.isArray(journal.operations)||!journal.operations.length||journal.operations.length>EDITOR_DRAFT_LIMITS.operations)throw new Error('Draft journal lacks valid bounded recovery history.');
  const seen=new Set(),sequences=[journal.baseSequence],operations=[];
  let reconstructedCharacters=journal.baseSequence.length;
  for(const operation of journal.operations){
    const before=sequences.at(-1),payload=operation?.payload;
    if(typeof operation?.id!=='string'||!operation.id||operation.id.length>256||seen.has(operation.id)||!payload||!Number.isSafeInteger(payload.start)||!Number.isSafeInteger(payload.end)||payload.start<0||payload.end<payload.start||payload.end>before.length||!validDNA(payload.sequence)||before.length-(payload.end-payload.start)+payload.sequence.length>EDITOR_DRAFT_LIMITS.bases)throw new Error('Invalid or oversized draft operation chain.');
    seen.add(operation.id);
    reconstructedCharacters+=before.length-(payload.end-payload.start)+payload.sequence.length;
    if(reconstructedCharacters>EDITOR_DRAFT_LIMITS.reconstructedCharacters)throw new Error('Draft reconstruction exceeds its memory bound.');
    const after=before.slice(0,payload.start)+payload.sequence+before.slice(payload.end);
    if(!compact&&(operation.expectedSequence!==before||operation.nextSequence!==after))throw new Error('Draft operation checkpoint mismatch.');
    if(compact&&('expectedSequence' in operation||'nextSequence' in operation))throw new Error('Unexpected redundant compact checkpoint.');
    sequences.push(after);operations.push({...operation,expectedSequence:before,nextSequence:after});
  }
  return {sequences,operations};
}

// Check before recursive copying/hashing. Legacy checkpoints are deliberately
// omitted before this walk; their strings must not be copied into compact bodies.
function boundedCopy(value,budget={nodes:0,characters:0},depth=0,ancestors=new Set()){
  if(++budget.nodes>EDITOR_DRAFT_LIMITS.metadataNodes||depth>EDITOR_DRAFT_LIMITS.metadataDepth)throw new Error('Draft metadata exceeds its structural bound.');
  if(typeof value==='string'){budget.characters+=value.length;if(budget.characters>EDITOR_DRAFT_LIMITS.serializedCharacters)throw new Error('Draft metadata exceeds its character bound.');return value;}
  if(value==null||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value))return value;
  if(typeof value!=='object'||ancestors.has(value)||!Array.isArray(value)&&![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw new Error('Draft metadata must be bounded acyclic JSON data.');
  ancestors.add(value);const result=Array.isArray(value)?[]:{};
  for(const key of Object.keys(value)){
    const descriptor=Object.getOwnPropertyDescriptor(value,key);if(!descriptor||!('value' in descriptor))throw new Error('Draft metadata accessors are unsupported.');
    budget.characters+=key.length;if(budget.characters>EDITOR_DRAFT_LIMITS.serializedCharacters)throw new Error('Draft metadata exceeds its character bound.');
    Object.defineProperty(result,key,{value:boundedCopy(descriptor.value,budget,depth+1,ancestors),enumerable:true,writable:true,configurable:true});
  }
  ancestors.delete(value);return result;
}
function checkRawDepth(raw){
  checkJSONDepth(raw,EDITOR_DRAFT_LIMITS.metadataDepth);
}

/** Capture a compact body synchronously, without cloning redundant checkpoints
 * or allocating an array of reconstructed sequences. Hash wrappers may be async
 * or synchronous; neither may mutate this captured body before finalization. */
export function prepareEditorDraftBody(draft,options={}){return prepareDraft(draft,options).body;}
// Only own data properties can seed reuse. Accessor-backed operations still
// follow the original validator without minting cached validation authority.
function operationValues(operation){
  if(!operation||typeof operation!=='object')return null;
  const fields=['id','payload','expectedSequence','nextSequence'].map(key=>Object.getOwnPropertyDescriptor(operation,key));
  if(fields.some(field=>!field||!('value' in field)))return null;
  const payload=fields[1].value;if(!payload||typeof payload!=='object')return null;
  const coordinates=['start','end','sequence'].map(key=>Object.getOwnPropertyDescriptor(payload,key));
  if(coordinates.some(field=>!field||!('value' in field)))return null;
  return [fields[0].value,...coordinates.map(field=>field.value),fields[2].value,fields[3].value];
}
const equalValues=(a,b)=>!!a&&!!b&&a.length===b.length&&a.every((value,index)=>value===b[index]);
function prepareDraft(draft,{strand='+'}={},cached=null,observe=null,capturePrefix=false){
  if(!['+','-'].includes(strand)||!validDNA(draft?.sequence)||!validDNA(draft.parentSequence))throw new Error('Invalid editor draft.');
  const {sequence,parentSequence,journal,...metadata}=draft;
  if(!journal||!validDNA(journal.baseSequence)||!validSource(journal.source)||!Number.isSafeInteger(journal.baseRevision)||journal.baseRevision<0||!Array.isArray(journal.operations)||!journal.operations.length||journal.operations.length>EDITOR_DRAFT_LIMITS.operations)throw new Error('Draft journal lacks valid bounded recovery history.');
  const {operations:originalOperations,...journalMetadata}=journal,operations=[],seen=new Set();
  const version=journal.source.sourceVersion,cacheableVersion=version==null||typeof version==='string';
  const lineage=[strand,journal.baseSequence,journal.baseRevision,journal.source.genome,journal.source.chrom,journal.source.start,version??null];
  const reusable=cacheableVersion&&cached&&equalValues(cached.lineage,lineage)&&originalOperations.length>=cached.operations.length&&cached.operations.every((values,index)=>equalValues(values,operationValues(originalOperations[index])));
  const prefix=[];let reused=0,rebuilt=0;
  const parentCanonical=display(parentSequence,strand);let before=journal.baseSequence,parentIndex=before===parentCanonical?0:-1,reconstructedCharacters=before.length;
  for(const [index,operation] of originalOperations.entries()){
    const payload=operation?.payload;
    const id=operation?.id,start=payload?.start,end=payload?.end,replacement=payload?.sequence;
    if(typeof id!=='string'||!id||id.length>256||seen.has(id)||!payload||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>before.length||!validDNA(replacement)||before.length-(end-start)+replacement.length>EDITOR_DRAFT_LIMITS.bases)throw new Error('Invalid or oversized draft operation chain.');
    seen.add(id);reconstructedCharacters+=before.length-(end-start)+replacement.length;
    if(reconstructedCharacters>EDITOR_DRAFT_LIMITS.reconstructedCharacters)throw new Error('Draft reconstruction exceeds its memory bound.');
    const expected=operation.expectedSequence,next=operation.nextSequence,values=[id,start,end,replacement,expected,next];
    // Descriptor preflight is only an optimization filter, never authority:
    // proxies/getters may disagree with descriptors. Match actual values used
    // by this invocation before skipping reconstruction.
    const after=reusable&&index<cached.operations.length&&equalValues(cached.operations[index],values)?(reused++,cached.operations[index][5]):(rebuilt++,before.slice(0,start)+replacement+before.slice(end));
    if(expected!==before||next!==after)throw new Error('Draft operation checkpoint mismatch.');
    if(parentIndex<0&&after===parentCanonical)parentIndex=index+1;
    const {expectedSequence,nextSequence,...compact}=operation;operations.push(compact);
    if(capturePrefix){const declared=operationValues(operation);prefix.push(equalValues(declared,values)?Object.freeze(values):null);}before=after;
  }
  if(display(before,strand)!==sequence)throw new Error('Displayed draft disagrees with canonical operation chain.');
  if(['sequence','parentSequence','journal','schema'].some(key=>key in metadata))throw new Error('Invalid compact draft metadata.');
  const body=boundedCopy({schema:EDITOR_DRAFT_SCHEMA,strand,metadata,journal:{...journalMetadata,operations},parent:parentIndex>=0?{checkpoint:parentIndex}:{literal:parentSequence}});
  // A changing caller may expose different values during the bounded copy.
  // Never seed future validation authority from a different compact payload.
  const copiedPrefixMatches=capturePrefix&&prefix.every((values,index)=>{const copied=body.journal.operations[index];return values&&equalValues(values.slice(0,4),[copied.id,copied.payload?.start,copied.payload?.end,copied.payload?.sequence]);});
  const copiedLineageMatches=equalValues(lineage,[strand,body.journal.baseSequence,body.journal.baseRevision,body.journal.source.genome,body.journal.source.chrom,body.journal.source.start,body.journal.source.sourceVersion??null]);
  if(observe)try{observe({reused,rebuilt});}catch{}
  return {body,prefix:copiedPrefixMatches&&copiedLineageMatches&&cacheableVersion?Object.freeze({lineage:Object.freeze(lineage),operations:Object.freeze(prefix)}):null};
}
export function finishEditorDraftBody(body,digest){
  if(typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest))throw new Error('Invalid draft integrity digest.');
  const serialized=JSON.stringify({...body,integrity:{algorithm:'SHA-256',digest}});
  return boundedSerializedDraft(serialized);
}
function boundedSerializedDraft(serialized){
  if(serialized.length>EDITOR_DRAFT_LIMITS.serializedCharacters)throw new Error('Compact draft exceeds its storage bound.');
  checkRawDepth(serialized);
  return serialized;
}

/** Pure async codec: never writes/removes storage. SHA256 detects corruption;
 * it is NOT authentication or proof of server acknowledgment. */
export async function encodeEditorDraft(draft,{strand='+'}={}){
  const body=prepareEditorDraftBody(draft,{strand});
  return finishEditorDraftBody(body,await inputHash(body));
}
const syncInputHash=value=>bytesToHex(sha256(new TextEncoder().encode(canonicalInput(value))));
export function encodeEditorDraftSync(draft,options={}){
  return encodeDraftSync(draft,options).serialized;
}
/** One private bounded prefix per storage lifetime. Never trusts caller object
 * identity or persists validation authority. Diagnostics carry counts only. */
export function createEditorDraftEncoder({onValidation}={}){
  let prefix=null;
  return Object.freeze({encode(draft,options={}){const result=encodeDraftSync(draft,options,prefix,typeof onValidation==='function'?onValidation:null,true);prefix=result.prefix;return result.serialized;},reset(){prefix=null;}});
}
function encodeDraftSync(draft,options={},prefix=null,onValidation=null,capturePrefix=false){
  // Preparation returns a bounded plain object (no getters/toJSON), and the
  // canonical serializer returns that exact object as JSON text. Hash once,
  // then reuse its text instead of serializing the full DNA payload again.
  const observer=typeof options.observe==='function'?options.observe:null;
  const mark=label=>{if(observer)try{observer(label);}catch{}};
  mark('editor-codec-prepare-begin');
  const prepared=prepareDraft(draft,options,prefix,onValidation,capturePrefix),body=prepared.body;
  mark('editor-codec-prepare-end');
  mark('editor-codec-canonical-begin');
  const canonical=canonicalInput(body);
  mark('editor-codec-canonical-end');
  if(canonical[0]!=='{'||canonical.at(-1)!=='}')throw new Error('Invalid canonical draft object.');
  mark('editor-codec-utf8-begin');
  const bytes=new TextEncoder().encode(canonical);
  mark('editor-codec-utf8-end');
  mark('editor-codec-hash-begin');
  const digest=editorDraftHash.hash(bytes);
  mark('editor-codec-hash-end');
  mark('editor-codec-envelope-begin');
  const integrity=JSON.stringify({algorithm:'SHA-256',digest});
  const serialized=boundedSerializedDraft(`${canonical.slice(0,-1)},"integrity":${integrity}}`);
  mark('editor-codec-envelope-end');
  return {serialized,prefix:prepared.prefix};
}

/** Failure preserves the raw persisted value for explicit copy/export/recovery.
 * Callers must not clear or replace it merely because decoding failed. */
export function decodeEditorDraftSync(raw,{strand='+'}={}){
  const preserve=(status,reason)=>({status,reason,raw});
  try {
    if(!['+','-'].includes(strand))return preserve('invalid','Unknown display strand.');
    if(typeof raw!=='string'||raw.length>EDITOR_DRAFT_LIMITS.serializedCharacters)return preserve('invalid','Persisted draft exceeds its parsing bound.');
    checkRawDepth(raw);
    const saved=boundedCopy(JSON.parse(raw));
    if(!saved||typeof saved!=='object'||Array.isArray(saved))return preserve('invalid','Invalid draft object.');
    if(saved.schema==null){
      if(!validDNA(saved.sequence)||!validDNA(saved.parentSequence))return preserve('invalid','Legacy draft text is unavailable or exceeds bounds.');
      if(saved.journal){const {sequences}=checkpoints(saved.journal);if(display(sequences.at(-1),strand)!==saved.sequence)return preserve('invalid','Legacy displayed draft does not match its journal.');}
      return {status:'ready',format:'legacy',draft:saved,raw};
    }
    if(saved.schema!==EDITOR_DRAFT_SCHEMA)return preserve('unsupported','Unsupported persisted draft version.');
    if(saved.strand!==strand)return preserve('invalid','Persisted draft display strand differs from this editor.');
    const {integrity,...body}=saved;
    if(integrity?.algorithm!=='SHA-256'||typeof integrity.digest!=='string'||syncInputHash(body)!==integrity.digest)return preserve('invalid','Persisted draft checksum mismatch.');
    const {sequences,operations}=checkpoints(body.journal,{compact:true});
    const parent=body.parent;
    let parentSequence;
    if(parent&&Object.keys(parent).length===1&&Number.isSafeInteger(parent.checkpoint)&&parent.checkpoint>=0&&parent.checkpoint<sequences.length)parentSequence=display(sequences[parent.checkpoint],strand);
    else if(parent&&Object.keys(parent).length===1&&validDNA(parent.literal))parentSequence=parent.literal;
    else return preserve('invalid','Invalid parent checkpoint representation.');
    if(!body.metadata||typeof body.metadata!=='object'||Array.isArray(body.metadata)||['sequence','parentSequence','journal','schema'].some(key=>key in body.metadata))return preserve('invalid','Invalid compact draft metadata.');
    return {status:'ready',format:EDITOR_DRAFT_SCHEMA,raw,draft:{...body.metadata,sequence:display(sequences.at(-1),strand),parentSequence,journal:{...body.journal,operations}}};
  } catch(error){return preserve('invalid',error.message||'Persisted draft cannot be decoded.');}
}
export async function decodeEditorDraft(raw,options={}){return decodeEditorDraftSync(raw,options);}
