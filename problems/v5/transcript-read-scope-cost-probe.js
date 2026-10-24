import {performance} from 'node:perf_hooks';
import {createTranscriptReadScope} from '../../shared/transcript-read-scope.js';
import {createEvidenceDependencySource,EVIDENCE_DEPENDENCY_SOURCE as brand} from '../../shared/evidence-selected-source.js';

// Bounded synthetic metadata probe, not a biological model/native/acceptance run.
// No new threshold: preserve original UI performance obligations separately.
for(const count of [1000,16000]){
 const models=Array.from({length:count},(_,index)=>({id:'model-'+index,genome:'hg38',chrom:'chr1',strand:'+',exons:[{start:0,end:30},{start:40,end:70}],cdsStart:0,cdsEnd:70,geneticCode:1}));
 const intent={id:'a',assembly:'hg38',source:'UCSC',sourceTrack:'genes',kind:'genes'};let sourceChecks=0;
 const track={...intent,[brand]:createEvidenceDependencySource({intent,assembly:'hg38',workspaceId:'workspace',actorId:'actor',sessionToken:{},ledger:{owns:()=>true},isCurrent:()=>true,readScope:{workspaceId:'workspace',isCurrent:()=>true},sourceOwner:{isCurrent:()=>{sourceChecks++;return true;}}})};
 const captureStart=performance.now(),scope=createTranscriptReadScope({models,sources:[{track,models}],workspaceId:'workspace',fallback:{isCurrent:()=>true}}),captureMs=performance.now()-captureStart;
 sourceChecks=0;const readStart=performance.now(),current=scope.isCurrent(),readMs=performance.now()-readStart;
 console.log(JSON.stringify({count,captureMs,current,readMs,sourceChecks}));
}
