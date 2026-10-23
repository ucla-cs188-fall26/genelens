import {readEvidenceProjectionInput} from '../src/evidence-payload-ownership.js';
const limit=()=>{const error=Error('Evidence projection logical accounting exceeds safe integer capacity.');error.name='ResourceLimitError';return error;};
function integer(value){if(!Number.isSafeInteger(value)||value<0)throw TypeError('Nonnegative safe integer projection count required.');return value;}
function sum(...terms){let value=0;for(const [factor,count] of terms){integer(count);const product=factor*count;if(!Number.isSafeInteger(product)||product<0||!Number.isSafeInteger(value+product))throw limit();value+=product;}return value;}
const vector=value=>Object.freeze(value);
function result(counts,transientBytes,retainedBytes,retainedRows,scratchRows,keySlots){return Object.freeze({counts:Object.freeze(counts),reservation:vector({readers:0,transientBytes,retainedBytes,rowSlots:sum([1,retainedRows],[1,scratchRows]),keySlots}),retainedCost:vector({readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0})});}
// Explicit virtual units only. No capacities/defaults/heap estimate; caller must
// reserve BEFORE merge/summary construction and transfer BEFORE ticket.finish.
export function estimateEvidenceProjection({scope,inputs,intentUnits,aliasCount,binCount=128}={}){
 if(!Array.isArray(inputs))throw TypeError('Exact positional producer inputs required.');
 const I=integer(intentUnits),A=integer(aliasCount),B=integer(binCount),P=inputs.length;if(B>128)throw RangeError('Original evidence summary bin limit required.');
 let D=0,R=0,V=0;
 for(const input of inputs){if(input==null)continue;const allocation=readEvidenceProjectionInput(input.ownership,input.data,scope);D=sum([1,D],[1,allocation.frameBytes]);R=sum([1,R],[1,allocation.rows]);V=sum([1,V],[1,allocation.versionEntries]);}
 const retainedBytes=sum([2,D],[2,I],[4096,B],[1024,P],[1024,A],[1,1024]),retainedRows=sum([4,R],[8,V],[32,B],[16,P],[16,A]),scratchRows=sum([16,R],[8,V],[32,B],[16,P],[16,A]);
 return result({frameBytes:D,rows:R,versionEntries:V,pageSlots:P,intentUnits:I,aliasCount:A,binCount:B},sum([4,D],[4,I],[4096,B],[1024,P],[1024,A],[1,1024]),retainedBytes,retainedRows,scratchRows,sum([4,D],[4,I],[64,B],[32,P],[32,A]));
}
export function estimateEvidenceEnvelope({intentUnits,aliasCount}={}){
 const I=integer(intentUnits),A=integer(aliasCount);
 return result({intentUnits:I,aliasCount:A},sum([4,I],[2048,A],[1,1024]),sum([2,I],[1024,A],[1,1024]),sum([16,A],[1,16]),sum([16,A],[1,16]),sum([4,I],[32,A],[1,32]));
}
