import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {verifyProjectArchive} from '../shared/project-archive.js';
import {captureWorkspaceExportSnapshot,prepareWorkspaceArchiveBundle} from '../src/workspace-export-artifacts.js';

function fixture(){
 const state=applyAction(initialState(),{id:'load-source',type:'load',payload:{genome:'custom',chrom:'ORIGINAL',start:0,sequence:'ACGT',source:'SIMULATED',tracks:[]}});
 const record={id:'record-original',kind:'tissue',manifest:{inputs:{note:'ORIGINAL'},scope:'scenario'},result:{unknown:['retained',17]},extra:{opaque:true}};
 state.researchRuns=[record];
 const work={id:'export-original',state,initial:structuredClone(state),events:[],revision:0},original={id:'obs',start:0,end:1,unknown:{full:true}},records=[original,original];
 const selected={name:'Observed summary',details:{aggregation:{count:5,originalFeatures:records},unknown:'KEEP'}},recovery=[{request:{id:'unknown-operation',type:'research',payload:{original:'INPUT'}},status:'unknown'}];
 let live=true,source=true,reads=0;
 const options={work,viewedState:state,selected,originalRecordsScope:{isCurrent:(item,rows)=>source&&item===selected&&rows===records},recovery,readStructures:async()=>{reads++;return [];},isCurrent:()=>live};
 return {options,work,record,records,selected,recovery,retire:()=>{live=false;},retireSelected:()=>{source=false;},get reads(){return reads;}};
}
test('snapshot capture performs no remote acquisition and keeps original run, repeated evidence and recovery objects',async()=>{
 const f=fixture(),snapshot=captureWorkspaceExportSnapshot(f.options);assert.equal(f.reads,0);
 const byId=id=>snapshot.rows.find(row=>row.id===id),run=byId('export.record.researchRuns.0');
 assert.equal(byId('export.selected-originals').scope,null);assert.match(byId('export.selected-originals').scopeReason,/usable genomic interval/);
 assert.equal(byId('export.vcf').enabled,false);assert.match(byId('export.vcf').reason,/verified reference window/);
 assert.deepEqual(JSON.parse((await run.prepare()).text),f.record);assert.match(run.description,/excludes newer tool drafts/);assert.match(run.description,/Scenario run/);
 const evidence=JSON.parse((await byId('export.selected-originals').prepare()).text);
 assert.deepEqual(evidence.originalRecords,f.records);assert.equal(evidence.summary.details.aggregation.count,5);assert.equal('originalFeatures'in evidence.summary.details.aggregation,false);assert.equal(evidence.summary.details.unknown,'KEEP');
 assert.deepEqual(JSON.parse((await byId('export.recovery').prepare()).text),f.recovery);assert.equal(f.reads,0);
 f.retireSelected();assert.equal(byId('export.selected-originals').isCurrent(),false);assert.equal(snapshot.isCurrent(),true);
});
test('saved versus historical sequence scope remains exact and browsing/drafts do not replace working FASTA',async()=>{
 const f=fixture(),event={id:'replace',type:'edit',payload:{start:0,end:1,sequence:'TT'}};
 f.work.events.push(event);f.work.revision=1;f.work.state=applyAction(f.work.state,event);
 const draft={owner:f.work.id,text:'NEVER_EXPORT_AS_SAVED'};
 const saved=captureWorkspaceExportSnapshot({...f.options,draft,viewedState:{...f.work.state,sequence:'BROWSED'}}),past=captureWorkspaceExportSnapshot({...f.options,historyIndex:0,draft});
 assert.match((await saved.rows.find(row=>row.id==='export.fasta').prepare()).text,/TTCGT/);
 assert.match((await past.rows.find(row=>row.id==='export.fasta').prepare()).text,/ACGT/);
 assert.doesNotMatch((await saved.rows.find(row=>row.id==='export.fasta').prepare()).text,/BROWSED|NEVER_EXPORT/);
 assert.equal(past.rows.find(row=>row.id==='export.fasta').scope.revision,0);
});
test('archive generation uses original producer, preserves non-atomic external evidence disclosure and verifies integrity',async()=>{
 const f=fixture(),snapshot=captureWorkspaceExportSnapshot(f.options),artifact=await snapshot.rows[0].prepare({isCurrent:snapshot.isCurrent});
 assert.equal(f.reads,1);assert.equal(artifact.name,'biolens-workspace.json');assert.equal(artifact.text,JSON.stringify(JSON.parse(artifact.text)));
 const bundle=JSON.parse(artifact.text);assert.equal(bundle.workspace.id,f.work.id);assert.equal(await verifyProjectArchive(bundle),true);
 assert.match(artifact.text,/not an atomic document\/evidence snapshot/);
});
test('a retired archive generation cannot continue after an external read and unavailable recovery stays explicit',async()=>{
 const f=fixture();let resolve;const pending=prepareWorkspaceArchiveBundle({...f.options,readStructures:()=>new Promise(done=>{resolve=done;})});
 f.retire();resolve([]);await assert.rejects(pending,/no longer current/);
 const valid=fixture(),snapshot=captureWorkspaceExportSnapshot({...valid.options,recoveryError:'storage unavailable'});
 assert.equal(snapshot.rows.some(row=>row.group==='Recovery originals'),false);assert.match(snapshot.emptyReasons['Recovery originals'],/storage unavailable/);
});
test('declared numeric versions remain visible metadata and explicit unknown versions do not borrow a context fallback',()=>{
 const f=fixture();Object.assign(f.selected,{genome:'custom',chrom:'ORIGINAL',start:0,end:1,sourceVersion:17});
 assert.equal(captureWorkspaceExportSnapshot(f.options).rows.find(row=>row.id==='export.selected-originals').scope.sourceVersion,17);
 f.selected.sourceVersion=null;f.selected.sourceContext={sourceVersion:'DO_NOT_BORROW'};
 assert.equal(captureWorkspaceExportSnapshot(f.options).rows.find(row=>row.id==='export.selected-originals').scope.sourceVersion,null);
});
