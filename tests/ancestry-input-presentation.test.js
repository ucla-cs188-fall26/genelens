import test from 'node:test';import assert from 'node:assert/strict';import {ancestryInputPresentation} from '../shared/ancestry-input-presentation.js';import {optimizerPreparationPresentation} from '../shared/optimizer-preparation-presentation.js';import {classifierGenotypeQC} from '../shared/ancestry-classifier-input.js';
test('ordered dosage checklist reports actual representation without claiming model or genotype QC',()=>{
 const input={sample:'declared',assembly:'hg19',encoding:'ordered-dosages',dosages:[0,1,3],provenance:{sourceRecordsSha256:'a'.repeat(64)}},before=JSON.stringify(input),view=optimizerPreparationPresentation('ancestry-classifier',input);
 assert.equal(view.rows.length,3);assert.equal(view.rows.some(row=>row.key==='genotypes'),false);assert.equal(view.rows.find(row=>row.key==='dosages').status,'present array');assert.match(view.guidance,/existing call-rate QC/);assert.equal(Object.hasOwn(view,'canRun'),false);assert.equal(classifierGenotypeQC(input,{model:{},markers:[]}).status,'UNKNOWN');assert.equal(JSON.stringify(input),before);
});
test('read-only classifier review distinguishes missing data from declared zero and retains full raw source',()=>{
 const input={sample:'a',assembly:'hg19',encoding:'ordered-dosages',dosages:[],model:{id:'M',version:'1',artifactSha256:'a'.repeat(64)},markerOrderSha256:'b'.repeat(64),provenance:{sourceRecordsSha256:'c'.repeat(64)},unknown:'PRIVATE UNKNOWN NEVER DISPLAY'},before=JSON.stringify(input),view=ancestryInputPresentation('ancestry-classifier',input);
 assert.equal(view.rows.find(row=>row.label==='Ordered dosage entries').value,'0');assert.equal(view.rows.some(row=>row.value==='PRIVATE UNKNOWN NEVER DISPLAY'),false);assert.match(view.reason,/not independent validation/);assert.equal(JSON.stringify(input),before);assert.equal(Object.hasOwn(view,'canRun'),false);
 const missing=ancestryInputPresentation('ancestry-classifier',{});assert.equal(missing.rows.find(row=>row.label==='Raw genotype entries').value,'unavailable');
});
test('population likelihood review keeps original panel provenance and does not manufacture mixture or ancestry percentages',()=>{
 const input={variants:[{id:'a',dosage:1}],populations:[{name:'P'}],provenance:{sample:'selected',panel:{id:'declared-panel',version:'v1',assembly:'hg38',source:'declared source',markerPolicy:'independent-marker QC'}}},before=JSON.stringify(input),view=ancestryInputPresentation('ancestry',input);
 assert.equal(view.rows.find(row=>row.label==='Observed marker entries').value,'1');assert.equal(view.rows.find(row=>row.label==='Declared panel ID').value,'declared-panel');assert.match(view.reason,/not ancestry percentages or admixture/);assert.equal(JSON.stringify(input),before);
 const incomplete=ancestryInputPresentation('ancestry',null);assert.equal(incomplete.status,'incomplete');assert.deepEqual(incomplete.rows,[]);
});
