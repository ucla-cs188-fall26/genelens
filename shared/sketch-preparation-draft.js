import {JOURNAL_LIMITS} from './recovery-journal.js';
import {canonicalInput} from './analysis-run.js';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';

export const SKETCH_PREPARATION_SCHEMA='biolens-sketch-preparation/1';
export const SKETCH_PREPARATION_MAX_BYTES=262144;
const kinds=new Set(['viewport-note','numeric-points','inline-highlight']);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&!/[\u0000-\u001f\u007f]/.test(value);
const keys=(value,allowed)=>object(value)&&Object.keys(value).every(key=>allowed.includes(key));
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const color=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const clone=value=>structuredClone(value);
function identityValid(identity){return keys(identity,['workspaceId','userId'])&&text(identity.workspaceId,128)&&text(identity.userId,128);}
function baselineValid(value,numeric){
 return keys(value,['genome','chrom','start','sequenceRevisionId','sourceVersion','range','strand','color',...(numeric?['shape']:[])])&&text(value.genome,4096)&&text(value.chrom,4096)&&integer(value.start)&&text(value.sequenceRevisionId,128)&&(value.sourceVersion===null||text(value.sourceVersion,1024))&&keys(value.range,['start','end'])&&integer(value.range.start)&&integer(value.range.end)&&value.range.end>=value.range.start&&['+','-'].includes(value.strand)&&(!numeric||['pen','arrow','rectangle','ellipse'].includes(value.shape))&&color(value.color);
}
function draftValid(value,kind){
 if(value===null)return true;
 if(!object(value)||!text(value.draftId,128)||!integer(value.generation))return false;
 if(kind==='numeric-points'||kind==='inline-highlight')return keys(value,['draftId','generation','text','baseline'])&&typeof value.text==='string'&&value.text.length<=(kind==='numeric-points'?SKETCH_PREPARATION_MAX_BYTES:200)&&baselineValid(value.baseline,kind==='numeric-points');
 const point=pair=>Array.isArray(pair)&&pair.length===2&&pair.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
 const anchor=keys(value.anchor,['genome','chrom','sceneLevel','center','span'])&&text(value.anchor.genome,80)&&text(value.anchor.chrom,80)&&['sequence','chromosome','genome'].includes(value.anchor.sceneLevel)&&Number.isFinite(value.anchor.center)&&Math.abs(value.anchor.center)<=1e12&&Number.isFinite(value.anchor.span)&&value.anchor.span>=12&&value.anchor.span<=5e9;
 if(!anchor||!color(value.color))return false;
 if(value.variant==='note')return keys(value,['draftId','generation','variant','text','position','anchor','color'])&&typeof value.text==='string'&&value.text.length<=200&&point(value.position);
 return value.variant==='stroke'&&keys(value,['draftId','generation','variant','points','anchor','color'])&&Array.isArray(value.points)&&value.points.length>=1&&value.points.length<=1024&&value.points.every(point);
}
export const sketchSubmissionType=kind=>['numeric-points','inline-highlight'].includes(kind)?'annotation':kind==='viewport-note'?'freeformAnnotation':null;
const subtypeMatches=(kind,payload)=>kind==='numeric-points'?payload?.kind==='locus-sketch':kind==='inline-highlight'?object(payload)&&(payload.kind===undefined||payload.kind==='highlight'):true;
function submissionValid(value,identity,kind){
 return keys(value,['operationId','draftId','generation','payloadDigest','type','workspaceId','userId','status','error'])&&text(value.operationId,80)&&text(value.draftId,128)&&integer(value.generation)&&typeof value.payloadDigest==='string'&&/^[0-9a-f]{64}$/.test(value.payloadDigest)&&value.type===sketchSubmissionType(kind)&&value.workspaceId===identity.workspaceId&&value.userId===identity.userId&&['submitted','unconfirmed','queued','conflict','rejected'].includes(value.status)&&(value.error===undefined||typeof value.error==='string'&&value.error.length<=1024);
}
export function makeSketchSubmission(identity,kind,metadata){
 if(!identityValid(identity)||!kinds.has(kind)||!keys(metadata,['operationId','draftId','generation','payloadDigest']))throw Error('Invalid sketch submission identity or metadata.');
 const submission={...metadata,type:sketchSubmissionType(kind),workspaceId:identity.workspaceId,userId:identity.userId,status:'submitted'};
 if(!submissionValid(submission,identity,kind))throw Error('Invalid sketch submission metadata.');
 return clone(submission);
}
export function makeSketchPreparation(identity,kind,draft=null,submissions=[]){
 if(!identityValid(identity)||!kinds.has(kind)||!draftValid(draft,kind)||!Array.isArray(submissions)||submissions.length>JOURNAL_LIMITS.entries||submissions.some(value=>!submissionValid(value,identity,kind))||new Set(submissions.map(value=>value.operationId)).size!==submissions.length||new Set(submissions.map(value=>JSON.stringify([value.draftId,value.generation]))).size!==submissions.length)throw Error('Invalid or full sketch preparation record.');
 const record={schema:SKETCH_PREPARATION_SCHEMA,identity:clone(identity),kind,draft:clone(draft),submissions:clone(submissions)};
 if(new TextEncoder().encode(JSON.stringify(record)).length>SKETCH_PREPARATION_MAX_BYTES-256)throw Error('Sketch preparation exceeds the existing local field limit.');
 return record;
}
export function readSketchPreparation(value,identity,kind){
 if(value===null)return {status:'absent'};
 try{
  if(!keys(value,['schema','identity','kind','draft','submissions'])||!Object.hasOwn(value,'draft')||!Object.hasOwn(value,'submissions')||value.schema!==SKETCH_PREPARATION_SCHEMA||value.kind!==kind||value.identity?.workspaceId!==identity.workspaceId||value.identity?.userId!==identity.userId)throw Error('Unknown sketch preparation.');
  const record=makeSketchPreparation(value.identity,kind,value.draft,value.submissions);
  return {status:'known',record};
 }catch{return {status:'unknown',raw:value};}
}
export const sameSketchBaseline=(left,right)=>canonicalInput(left)===canonicalInput(right);
export const sketchPayloadDigest=payload=>bytesToHex(sha256(new TextEncoder().encode(canonicalInput(payload))));
export function sketchAcknowledgementMatches(submission,kind,{workspaceId,event}={}){
 return workspaceId===submission.workspaceId&&event?.id===submission.operationId&&event.type===submission.type&&event.userId===submission.userId&&subtypeMatches(kind,event.payload);
}
export function sketchJournalMatches(submission,kind,entry){
 const request=entry?.request;
 if(!request||!object(request.payload)||!['queued','conflict','rejected'].includes(entry.status)||request.id!==submission.operationId||request.workspaceId!==submission.workspaceId||request.userId!==submission.userId||request.type!==submission.type||!subtypeMatches(kind,request.payload))return false;
 try{return sketchPayloadDigest(request.payload)===submission.payloadDigest;}catch{return false;}
}
