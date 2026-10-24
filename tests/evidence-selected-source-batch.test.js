import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceDependencySource,bindSelectedEvidenceRecord,bindSelectedEvidenceRecords,EVIDENCE_DEPENDENCY_SOURCE as brand} from '../shared/evidence-selected-source.js';
import {transcriptContextModels,transcriptContextParts} from '../shared/transcript-context.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
const intent={id:'a',source:'UCSC',assembly:'hg38',sourceTrack:'a',kind:'conservation'};
function fixture(){let live=true,calls=0;const sourceOwner={isCurrent(){calls++;return live;}},token=createEvidenceDependencySource({intent,assembly:'hg38',workspaceId:'workspace',actorId:'actor',sessionToken:{},ledger:{owns:()=>live},isCurrent:()=>live,readScope:{workspaceId:'workspace',isCurrent:()=>live},sourceOwner});return {source:{[brand]:token},retire(){live=false;},calls:()=>calls};}
test('16000-row batch has constant ownership reads and preserves all scientific fields',()=>{const f=fixture(),gate={},details={},rows=Array.from({length:16000},(_,i)=>({id:i,details,gate})),before=f.calls(),bound=bindSelectedEvidenceRecords(rows,f.source);assert.equal(f.calls()-before,4);assert.equal(bound.length,16000);for(let i=0;i<rows.length;i++){assert.equal(bound[i][brand],f.source[brand]);assert.equal(bound[i].details,details);assert.equal(bound[i].gate,gate);assert.equal(rows[i][brand],undefined);}f.retire();assert.equal(bindSelectedEvidenceRecords(rows,f.source),rows);assert.equal(bindSelectedEvidenceRecord(rows[0],f.source),rows[0]);});
test('row getter retirement during batch refuses every newly branded row',()=>{const f=fixture(),rows=[{id:1},{get id(){f.retire();return 2;}}];assert.equal(bindSelectedEvidenceRecords(rows,f.source),rows);assert.equal(rows[0][brand],undefined);assert.equal(rows[1][brand],undefined);});
test('unregistered JSON token cannot batch-brand rows',()=>{const rows=[{id:1}];assert.equal(bindSelectedEvidenceRecords(rows,{[brand]:{}}),rows);});

test('actual context and exon projection use constant ownership reads per source batch',()=>{
 const f=fixture(),gate={isCurrent:()=>true},features=Array.from({length:64},(_,index)=>({id:'gene-'+index,name:'Original '+index,start:0,end:258,strand:'+',details:{transcriptModel:{id:'TX-'+index,status:'noncoding',strand:'+',cdsSegments:[],exons:Array.from({length:129},(_,ordinal)=>({start:ordinal*2,end:ordinal*2+1}))}}}));
 const track={...intent,...f.source,kind:'genes',features,[AUTOMATIC_PRESENTATION_GATE]:gate},before=f.calls(),models=transcriptContextModels([track],{min:0,max:300});
 assert.equal(f.calls()-before,4,'context must qualify once before and after the source batch');assert.deepEqual(models.map(model=>model.id),features.map(feature=>feature.id));
 for(let index=0;index<models.length;index++){assert.equal(models[index][brand],f.source[brand]);assert.equal(models[index][AUTOMATIC_PRESENTATION_GATE],gate);assert.equal(models[index].details,features[index].details);}
 const beforeParts=f.calls(),parts=transcriptContextParts(models[0]);assert.equal(parts.length,129);assert.equal(f.calls()-beforeParts,4,'all exon parts share two complete source checks');
 for(const part of parts){assert.equal(part[brand],f.source[brand]);assert.equal(part[AUTOMATIC_PRESENTATION_GATE],gate);}assert.equal(features[0][brand],undefined);
});
