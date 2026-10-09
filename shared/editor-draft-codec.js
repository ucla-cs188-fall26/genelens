import {inputHash} from './analysis-run.js';
import {reverseComplement} from './model.js';

export const EDITOR_DRAFT_SCHEMA='biolens-editor-draft/2';
export const EDITOR_DRAFT_LIMITS=Object.freeze({bases:100000,operations:1000,serializedCharacters:2000000,reconstructedCharacters:20000000});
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

/** Pure async codec: never writes/removes storage. SHA256 detects corruption;
 * it is NOT authentication or proof of server acknowledgment. */
export async function encodeEditorDraft(draft,{strand='+'}={}){
  if(!['+','-'].includes(strand)||!validDNA(draft?.sequence)||!validDNA(draft.parentSequence))throw new Error('Invalid editor draft.');
  const captured=structuredClone(draft),{sequences}=checkpoints(captured.journal);
  if(display(sequences.at(-1),strand)!==captured.sequence)throw new Error('Displayed draft disagrees with canonical operation chain.');
  const {sequence,parentSequence,journal,...metadata}=captured;
  const parentCanonical=display(parentSequence,strand),index=sequences.indexOf(parentCanonical);
  const body={schema:EDITOR_DRAFT_SCHEMA,strand,metadata,
    journal:{...journal,operations:journal.operations.map(({expectedSequence,nextSequence,...operation})=>operation)},
    // This index saves bytes only. It MUST NOT be interpreted as acknowledged.
    parent:index>=0?{checkpoint:index}:{literal:parentSequence}};
  const serialized=JSON.stringify({...body,integrity:{algorithm:'SHA-256',digest:await inputHash(body)}});
  if(serialized.length>EDITOR_DRAFT_LIMITS.serializedCharacters)throw new Error('Compact draft exceeds its storage bound.');
  return serialized;
}

/** Failure preserves the raw persisted value for explicit copy/export/recovery.
 * Callers must not clear or replace it merely because decoding failed. */
export async function decodeEditorDraft(raw,{strand='+'}={}){
  const preserve=(status,reason)=>({status,reason,raw});
  try {
    if(!['+','-'].includes(strand))return preserve('invalid','Unknown display strand.');
    if(typeof raw!=='string'||raw.length>EDITOR_DRAFT_LIMITS.serializedCharacters)return preserve('invalid','Persisted draft exceeds its parsing bound.');
    const saved=JSON.parse(raw);
    if(!saved||typeof saved!=='object'||Array.isArray(saved))return preserve('invalid','Invalid draft object.');
    if(saved.schema==null){
      if(!validDNA(saved.sequence)||!validDNA(saved.parentSequence))return preserve('invalid','Legacy draft text is unavailable or exceeds bounds.');
      if(saved.journal){const {sequences}=checkpoints(saved.journal);if(display(sequences.at(-1),strand)!==saved.sequence)return preserve('invalid','Legacy displayed draft does not match its journal.');}
      return {status:'ready',format:'legacy',draft:saved,raw};
    }
    if(saved.schema!==EDITOR_DRAFT_SCHEMA)return preserve('unsupported','Unsupported persisted draft version.');
    if(saved.strand!==strand)return preserve('invalid','Persisted draft display strand differs from this editor.');
    const {integrity,...body}=saved;
    if(integrity?.algorithm!=='SHA-256'||typeof integrity.digest!=='string'||await inputHash(body)!==integrity.digest)return preserve('invalid','Persisted draft checksum mismatch.');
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
