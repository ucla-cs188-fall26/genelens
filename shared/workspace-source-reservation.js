import {estimateEvidenceEnvelope} from './evidence-projection-policy.js';
const freeze=Object.freeze;
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Workspace source accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
const sum=(...terms)=>integer(terms.reduce((total,value)=>total+integer(value),0));
const authContinuityControl=estimateEvidenceEnvelope({intentUnits:0,aliasCount:16});
// Original client native constructor formula, also used before owned server commit.
export function workspaceSourceReservation(shape,{following=false,construction='legacy'}={}){
 const C=sum(shape.objects,shape.arrays),K=integer(shape.totalOwnKeys),V=integer(shape.scalars),S=integer(shape.stringUnits),D=integer(shape.bytes),U=integer(shape.totalOwnKeyUnits);
 // Every native container can conservatively be a run member. Pay for the
 // private weak membership entry and occurrence proof before native freeze.
 const retainedBytes=sum(2*D,2*S,64*K,320*C,32*V,2048),retainedRows=sum(16*C,2*K,V,32);
 if(!['legacy','native-dfs'].includes(construction))throw TypeError('Unknown native workspace construction profile.');
 const H=construction==='native-dfs'?integer(shape.maxDepth):0,M=construction==='native-dfs'?integer(shape.maxOwnStringKeys):0;
 // The full native JSON freeze pushes one child at a time. Only ancestor
 // ownKeys arrays and frames coexist; all body/membership costs stay above.
 // Saturate BEFORE multiplication so an oversized declared H*M cannot wrap.
 const scratchKeys=construction==='native-dfs'?(M===0?0:H>Math.floor(K/M)?K:integer(H*M)):K;
 const scratchFrames=construction==='native-dfs'?Math.min(C,H):C;
 const follow=following?estimateEvidenceEnvelope({intentUnits:0,aliasCount:4}):null;return freeze({reservation:freeze({readers:0,transientBytes:sum(4*D,2*U,retainedBytes,authContinuityControl.reservation.transientBytes,follow?.reservation.transientBytes??0),retainedBytes:sum(retainedBytes,authContinuityControl.reservation.retainedBytes,follow?.reservation.retainedBytes??0),rowSlots:sum(retainedRows,integer(2*scratchKeys),integer(4*scratchFrames),32,authContinuityControl.reservation.rowSlots,follow?.reservation.rowSlots??0),keySlots:sum(K,64,authContinuityControl.reservation.keySlots,follow?.reservation.keySlots??0)}),retained:freeze({readers:0,transientBytes:0,retainedBytes:sum(retainedBytes,authContinuityControl.retainedCost.retainedBytes),rowSlots:sum(retainedRows,authContinuityControl.retainedCost.rowSlots),keySlots:0}),...(follow?{following:follow.retainedCost}:{})});
}
