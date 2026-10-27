import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {tools} from '../shared/examples.js';
import {researchProjects} from '../shared/research-examples.js';
import {readLosslessJSONObject} from '../shared/lossless-json-object.js';
import {readToolDraftIntent} from '../shared/tool-draft-wrapper.js';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {isAF3SeedDraftValue} from '../shared/af3-seed-draft.js';
const digest=text=>bytesToHex(sha256(new TextEncoder().encode(text)));
const providerFields=[
 ['alphafold','existing','accession','Existing structure · Accession'],
 ['alphafold','similarity','protein','Protein similarity · Query sequence'],
 ['alphafold','similarity','email','Protein similarity · Private contact email'],
 ['alphafold','predict','name','AF3 prediction · Job name'],
 ['alphafold','predict','type','AF3 prediction · Sequence type'],
 ['alphafold','predict','sequence','AF3 prediction · Sequence'],
 ['alphafold','predict','partners','AF3 prediction · Partner chains'],
 ['alphafold','predict','seed','AF3 prediction · Random seed'],
 ['training','pretrained','pretrainedMode','Pretrained model · Mode'],
 ['training','pretrained','pretrainedPrompt','Pretrained model · Prompt'],
 ['training','train','config','Train model · Dataset and configuration'],
 ['training','generate','modelId','Generate candidate · Model selection'],
 ['training','generate','functionText','Generate candidate · Desired function'],
 ['training','generate','temperature','Generate candidate · Temperature'],
];
const declaredInputs=[...tools.map(([tool,label])=>({panel:'optimization',tool,label,storagePanel:'optimization:tool:'+tool,field:'input'})),...researchProjects.map(([tool,label])=>({panel:'research',tool,label,storagePanel:'research:tool:'+tool,field:'input'})),...providerFields.map(([panel,tool,field,label])=>({panel,tool,field,label,storagePanel:panel}))];
/** Declared original optimizer/Research inputs only; never adopts foreign keys.
 * Captures contain fixed fingerprints/receipts, not duplicate scientific data. */
export function createOwnedToolDraftInventory({identity,isCurrent,store=workspaceFieldStore,storage=()=>globalThis.localStorage}){
 const actor=identity?.userId,workspace=identity?.workspaceId,epoch=store.actorVersion(),captures=new WeakMap(),summaries=new Map(),invalidated=new Set();
 const current=()=>{try{return typeof actor==='string'&&!!actor&&typeof workspace==='string'&&!!workspace&&store.actorAvailable(actor)&&store.actorVersion()===epoch&&isCurrent()===true&&store.actorAvailable(actor)&&store.actorVersion()===epoch;}catch{return false;}};
 const storageKey=descriptor=>'biolens:tool-draft:v2:'+JSON.stringify([actor,workspace,descriptor.storagePanel,descriptor.field]);
 function read(){
  if(!current())return {status:'unavailable',records:[]};const records=[];let partial=false;
  for(const descriptor of declaredInputs){
   const {panel,tool,label,field,storagePanel}=descriptor;
   if(!current())return {status:'unavailable',records:[]};const key=storageKey(descriptor);let raw=null,status='unclassified',reason=null,exportable=false;
   const live=store.inspectDeclaredField(workspace,storagePanel,field);
   const receipt=live?.receipt??null,previous=summaries.get(key);
   if(previous&&previous.receipt===receipt&&!invalidated.has(key)){if(previous.row){records.push(previous.row);if(previous.row.status!=='user-edit')partial=true;}continue;}
   invalidated.delete(key);
   try{
    raw=storage().getItem(key);if(!current())return {status:'unavailable',records:[]};
    if(raw===null&&!live){summaries.set(key,{receipt,row:null});continue;}
    if(raw===null){if(live.intent!=='user-edit'){summaries.set(key,{receipt,row:null});continue;}status='memory-only';reason='This user-edited input is retained in memory only.';}
    else if(typeof raw!=='string'||raw.length>262144){status='unknown';reason='Original input exceeds its existing local field limit; stored bytes remain unchanged.';}
    else{
     const parsed=readLosslessJSONObject(raw);exportable=true;
     const validValue=field==='seed'?isAF3SeedDraftValue(parsed.model.value):field==='temperature'?typeof parsed.model.value==='number'&&Number.isFinite(parsed.model.value):typeof parsed.model.value==='string';
     if(['version','value','_biolensDraftIntent'].some(name=>parsed.entries.filter(entry=>entry.key===name).length>1)||parsed.model.version!==2||!validValue)throw Error('Original input wrapper is unsupported or ambiguous.');
     status=readToolDraftIntent(parsed.model);
     if(live&&(live.storageError||live.value!==parsed.model.value)){status='memory-only';reason='The in-memory input differs from its stored original. Both remain retained.';}
     else if(status==='automatic'){summaries.set(key,{receipt,row:null});continue;}
     else if(status==='unclassified')reason='This saved input predates user-edit classification; it may be a default, a historical input or a user draft.';
     else if(status==='unknown')reason='Original input intent is unsupported; its bytes remain unchanged.';
    }
   }catch(error){status=live?.intent==='user-edit'?'memory-only':'unknown';reason=error.message;exportable=typeof raw==='string'&&raw.length<=262144;}
   if(!current())return {status:'unavailable',records:[]};
   const token=Object.freeze({});captures.set(token,{key,panel,tool,field,storagePanel,memoryOnly:status==='memory-only',fingerprint:typeof raw==='string'&&raw.length<=262144?digest(raw):null,rawAbsent:raw===null,receipt:live?.receipt??null,exportable});
   if(status!=='user-edit')partial=true;
   const row=Object.freeze({panel,tool,field,label,userId:actor,workspaceId:workspace,status,reason,token,exportable,canOpen:status==='user-edit'||live?.intent==='user-edit',hasMemoryOnly:status==='memory-only'&&['string','number'].includes(typeof live?.value)});summaries.set(key,{receipt,row});records.push(row);
  }
  return current()?{status:partial?'partial':'known',records,scope:'declared-tool-input-fields'}:{status:'unavailable',records:[]};
 }
 function matches(token){
  const capture=token&&captures.get(token);if(!capture||!current()||capture.receipt&&!store.receiptCurrent(capture.receipt))return null;
  try{const raw=storage().getItem(capture.key);if(!current()||capture.receipt&&!store.receiptCurrent(capture.receipt))return null;if(capture.rawAbsent?raw!==null:typeof raw!=='string'||raw.length>262144||digest(raw)!==capture.fingerprint)return null;return {capture,raw};}catch{return null;}
 }
 function memory(token){const capture=token&&captures.get(token);if(!capture?.memoryOnly||!capture.receipt||!current()||!store.receiptCurrent(capture.receipt))return null;const live=store.inspectDeclaredField(workspace,capture.storagePanel,capture.field);return live?.receipt===capture.receipt&&['string','number'].includes(typeof live.value)&&current()?live:null;}
 function invalidateStorageKey(key){if(!current())return false;if(key===null){summaries.clear();invalidated.clear();return true;}if(!declaredInputs.some(descriptor=>storageKey(descriptor)===key))return false;invalidated.add(key);return true;}
 return Object.freeze({read,invalidateStorageKey,isCurrent:token=>!!matches(token)||!!memory(token),exportOriginal(token){const match=matches(token);return match&&match.capture.exportable?{status:'ready',text:match.raw}:{status:'unavailable'};},exportMemoryInput(token){const live=memory(token);return live?{status:'ready',text:typeof live.value==='string'?live.value:JSON.stringify(live.value)}:{status:'unavailable'};}});
}
