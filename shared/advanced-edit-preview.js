import {canonicalEditSplice} from './model.js';
import {declaredSourceVersion} from './local-layer-state.js';
import {EDIT_CONTEXT_BASES} from './edit-operation-descriptor.js';

/** Preserve the original producer's submitted payload bytes and coordinates. */
export function advancedEditPayload(mode,range,replacementDNA){return {start:range.start,end:mode==='insert'?range.start:range.end,sequence:mode==='delete'?'':replacementDNA.replace(/\s/g,'')};}
export function prepareAdvancedEditPreview({mode,state,range,replacementDNA,strand='+',workspaceId=null,revision=null}){
 if(!['replace','insert','delete'].includes(mode))throw Error('Choose Replace, Insert or Delete before reviewing an advanced edit.');
 const payload=advancedEditPayload(mode,range,replacementDNA),canonical=canonicalEditSplice(state,payload),removed=state.sequence.slice(canonical.start,canonical.end),inserted=canonical.sequence;
 const origin=Number.isSafeInteger(state.start)?state.start:null,absolute=origin!==null&&Number.isSafeInteger(origin+canonical.end)?{start:origin+canonical.start,end:origin+canonical.end}:null;
 return Object.freeze({mode,payload:Object.freeze(payload),source:Object.freeze({workspaceId,genome:state.genome??null,chrom:state.chrom??null,start:origin,revision,sequenceRevision:state.sequenceRevision?.id??null,sourceVersion:declaredSourceVersion(state)}),target:Object.freeze({domain:'working',start:canonical.start,end:canonical.end,absolute:absolute&&Object.freeze(absolute),boundary:canonical.start===canonical.end}),removed,inserted,beforeLength:state.sequence.length,afterLength:state.sequence.length-removed.length+inserted.length,displayStrand:['+','-'].includes(strand)?strand:null,context:Object.freeze({left:state.sequence.slice(Math.max(0,canonical.start-EDIT_CONTEXT_BASES),canonical.start),right:state.sequence.slice(canonical.end,canonical.end+EDIT_CONTEXT_BASES)}),rawReplacement:replacementDNA});
}
