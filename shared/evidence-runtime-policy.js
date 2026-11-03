import {EVIDENCE_PROGRESS_LIMITS} from './evidence-progress-wire.js';
import {evidenceReservationFromLimits} from './evidence-resource-ledger.js';
const Mi=1024*1024,fields=['readers','transientBytes','retainedBytes','rowSlots','keySlots'];
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
const vector=(readers,transientBytes,retainedBytes,rowSlots,keySlots)=>Object.fromEntries(fields.map((key,i)=>{const value=[readers,transientBytes,retainedBytes,rowSlots,keySlots][i];if(!Number.isSafeInteger(value)||value<0)throw RangeError('Unsafe logical policy vector.');return [key,value];}));
const add=(a,b)=>vector(...fields.map(key=>{const value=a[key]+b[key];if(!Number.isSafeInteger(value))throw RangeError('Logical policy arithmetic overflow.');return value;}));
// Logical accounting units, not measured memory. Generous so large legacy workspaces (and history views of them) open; the browser is the real limit.
const evidence={capacity:vector(2,12288*Mi,8192*Mi,1073741824,10240*Mi),foregroundReserve:vector(0,0,0,0,0),
 readerPolicy:{priority:'evidence',reservation:evidenceReservationFromLimits(EVIDENCE_PROGRESS_LIMITS)},
 cachePolicy:{maxEntries:96,maxBytes:32*Mi},projectionPolicy:{kind:'logical-v1',priority:'evidence'}};
const reference={capacity:vector(3,192*Mi,128*Mi,65536,16*Mi),foregroundReserve:vector(1,64*Mi,36*Mi,16384,4*Mi),
 transportLimits:{maxBodyBytes:Mi,maxDepth:64,maxRequestBases:100000},
 nativeReservation:vector(1,64*Mi,2*Mi,8192,4*Mi),storeReservation:vector(0,0,32*Mi,8192,0),
 priorityByPurpose:{'visible-sequence':'foreground','motif-halo':'evidence','transcript-flank':'evidence',prefetch:'evidence'},
 serverClassByPurpose:{'visible-sequence':'foreground','motif-halo':'background','transcript-flank':'background',prefetch:'prefetch'}};
// Explicit named LOGICAL policy only. No App invocation or automatic default.
// Unconsumed P settings are not proof of actual reference admission/ownership.
const policy=freeze({name:'desktop-wire-logical-v1',revision:'p-reader3-20261023',units:'logical-accounting-v1',wireLimits:EVIDENCE_PROGRESS_LIMITS,evidence,reference,
 aggregate:{capacity:add(evidence.capacity,reference.capacity),foregroundReserve:{...reference.foregroundReserve}}});
const selectedEvidence={...evidence,capacity:add(evidence.capacity,evidence.readerPolicy.reservation),structureReserve:{...evidence.readerPolicy.reservation}};
const selectedReference={...reference,capacity:add(reference.capacity,reference.nativeReservation),structureReserve:{...reference.nativeReservation}};
const selected=freeze({name:'desktop-wire-logical-v2-selected',revision:'selected-delivery-reserve-20261023',units:policy.units,wireLimits:policy.wireLimits,evidence:selectedEvidence,reference:selectedReference,
 aggregate:{capacity:add(selectedEvidence.capacity,selectedReference.capacity),foregroundReserve:{...reference.foregroundReserve},structureReserve:add(selectedEvidence.structureReserve,selectedReference.structureReserve)}});
export function evidenceRuntimePolicy(name){if(name===policy.name)return policy;if(name===selected.name)return selected;throw TypeError('Explicit supported evidence runtime policy name required.');}
