import test from 'node:test';
import assert from 'node:assert/strict';
import {projectTissuePreparation} from '../shared/tissue-preparation-presentation.js';

test('tissue effective fields use config over patient and preserve the shadowed path',()=>{
 const raw='{"patient":{"budget":1500,"max_tissues":2,"max_turnaround":30},"config":{"budget":2000.5}}';
 const result=projectTissuePreparation(raw);assert.equal(result.status,'ready');assert.equal(result.shape,'patient');
 const budget=result.effectiveFields.find(f=>f.key==='budget');assert.equal(budget.value,2000.5);assert.deepEqual(budget.path,['config','budget']);assert.deepEqual(budget.shadowedPaths,[['patient','budget']]);
 assert.deepEqual(result.effectiveFields.find(f=>f.key==='max_tissues').path,['patient','max_tissues']);
});
test('tissue legacy flat input remains flat and omitted defaults never become fabricated arrays or zero counts',()=>{
 const raw='{"budget":12.5,"max_turnaround":0.5,"vendor":900719925474099312345}';
 const result=projectTissuePreparation(raw);assert.equal(result.shape,'flat');assert.deepEqual(result.effectiveFields.find(f=>f.key==='budget').path,['budget']);
 assert.equal(result.effectiveFields.find(f=>f.key==='max_turnaround').value,0.5);
 for(const dataset of Object.values(result.datasets)){assert.equal(dataset.status,'omitted');assert.equal(dataset.count,null);assert.equal(dataset.rows,null);}
});
test('tissue array precedence and top-level expression preserve original occurrences and fractional inputs',()=>{
 const input={patient:{candidate_genes:[{gene:'shadowed'}],tissues:[{name:'shadowed'}],expression:[{gene:'ignored'}]},config:{candidate_genes:[{gene:'',min_reads:1.25,prior:0.5}],tissues:[]},expression:[{gene:'',tissue:'blood',median_TPM:1,expression_variability:0.2,source:'user-declared-label'}]};
 const result=projectTissuePreparation(JSON.stringify(input));assert.equal(result.datasets.candidateGenes.rows[0].gene,'');assert.equal(result.datasets.candidateGenes.rows[0].min_reads,1.25);assert.deepEqual(result.datasets.candidateGenes.path,['config','candidate_genes']);
 assert.equal(result.datasets.tissues.count,0);assert.equal(result.datasets.tissues.status,'supplied');assert.deepEqual(result.datasets.expression.path,['expression']);assert.equal(result.datasets.expression.rows[0].source,'user-declared-label');
 assert.match(result.datasets.expression.sourceLabel,/supplied/i);assert.doesNotMatch(result.datasets.expression.sourceLabel,/verified|measured/i);
});
test('tissue malformed explicit containers never silently fall back to synthetic defaults',()=>{
 for(const raw of ['{"patient":null,"budget":1}','{"patient":[],"budget":1}','{"config":null}','{"config":[]}','{"patient":'])assert.equal(projectTissuePreparation(raw).status,'unavailable');
 const result=projectTissuePreparation('{"patient":{"candidate_genes":null},"expression":null}');assert.equal(result.datasets.candidateGenes.status,'unavailable');assert.equal(result.datasets.candidateGenes.rows,null);assert.equal(result.datasets.expression.status,'unavailable');
});
test('tissue snapshot retains every one of1001 supplied row occurrences in original order',()=>{
 const rows=Array.from({length:1001},(_,i)=>({gene:`G${i}`,tissue:'blood',median_TPM:i}));rows[32]={...rows[31]};
 const result=projectTissuePreparation(JSON.stringify({expression:rows}));assert.equal(result.datasets.expression.count,1001);assert.deepEqual(result.datasets.expression.rows,rows);assert.equal(result.datasets.expression.rows.at(-1).gene,'G1000');
});
