// Bounded diagnostic: measured small single-row loop; measured full batch.
// No deadline, policy, assertion or scientific-store mutation.
import {performance} from 'node:perf_hooks';
import {initialState,applyAction} from '../../shared/model.js';
import {advanceEvidenceDependencySourceReceipt as advance,freezeEvidenceDependencyCatalog} from '../../shared/evidence-dependency-source-receipt.js';
import {createEvidenceDependencySource,bindSelectedEvidenceRecord,bindSelectedEvidenceRecords,EVIDENCE_DEPENDENCY_SOURCE as brand} from '../../shared/evidence-selected-source.js';
const intent={id:'a',source:'UCSC',assembly:'hg38',catalogId:'a',sourceTrack:'a',kind:'conservation',type:'bigWig'};
const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:20,sequence:'N'.repeat(20),source:'UCSC',tracks:[intent]}});
for(const frozen of [false,true])for(const size of [100,20000]){
 const catalog=Array.from({length:size},(_,i)=>({...intent,id:'catalog'+i,sourceTrack:'catalog'+i})),events=Array.from({length:1000},(_,i)=>({id:'event'+i,type:'view',payload:{center:i}})),work={id:'workspace',state,initial:state,revision:events.length,events},options={assembly:'hg38',catalog};const freezeStart=performance.now();if(frozen)freezeEvidenceDependencyCatalog(catalog);const freezeMs=performance.now()-freezeStart,coldStart=performance.now(),receipt=advance(null,work,options),coldMs=performance.now()-coldStart;let reads=0;
 const sourceOwner={isCurrent(){reads++;const next=advance(receipt,work,options);return next?.dnaEpoch===receipt.dnaEpoch;}};
 const token=createEvidenceDependencySource({intent,assembly:'hg38',workspaceId:'workspace',actorId:'actor',sessionToken:{},ledger:{owns:()=>true},isCurrent:()=>true,readScope:{workspaceId:'workspace',isCurrent:()=>true},sourceOwner}),source={[brand]:token},rows=Array.from({length:16000},(_,id)=>({id,start:id,end:id+1}));
 reads=0;let begin=performance.now();for(const row of rows.slice(0,16))bindSelectedEvidenceRecord(row,source);const singleMs=performance.now()-begin,singleReads=reads;
 reads=0;begin=performance.now();const bound=bindSelectedEvidenceRecords(rows,source),batchMs=performance.now()-begin;
 console.log(JSON.stringify({frozen,freezeMs,coldMs,catalog:size,history:1000,singleMeasuredRows:16,singleMs,singleReads,single16000RowsExtrapolatedMs:singleMs*1000,batchMeasuredRows:bound.length,batchMs,batchReads:reads}));
}

