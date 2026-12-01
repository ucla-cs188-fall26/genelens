import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {MODEL_STEPS,datasetSummary,generationChecklist} from '../shared/model-task-clarity.js';
import {trainingExample} from '../shared/training-example.js';

test('the built-in example reads as a complete dataset with its taught tasks named',()=>{
 const summary=datasetSummary(JSON.stringify(trainingExample,null,2));
 assert.equal(summary.status,'ready');
 assert.equal(summary.pairCount,trainingExample.pairs.length);
 assert.equal(summary.validationCount,trainingExample.validationPairs.length);
 assert.deepEqual(summary.problems,[]);
 assert.equal(summary.tasks.length,new Set(trainingExample.pairs.map(pair=>pair.function)).size);
 assert.match(summary.headline,/teaching examples/);
 assert.match(summary.detail,/20 training steps/);
});

test('unreadable, empty and partial datasets are described without guessing a fix',()=>{
 assert.equal(datasetSummary('{').status,'unreadable');
 assert.equal(datasetSummary('   ').status,'empty');
 assert.equal(datasetSummary('[]').status,'unreadable');
 const noValidation=datasetSummary(JSON.stringify({pairs:[{function:'f',dna:'ACGT'}]}));
 assert.equal(noValidation.status,'incomplete');
 assert.equal(noValidation.pairCount,1);
 assert.ok(noValidation.problems.some(problem=>problem.includes('held-out')));
 assert.match(noValidation.detail,/No step count recorded/);
});

test('examples missing DNA or a description are counted, never silently dropped',()=>{
 const summary=datasetSummary(JSON.stringify({pairs:[{function:'ok',dna:'ACGT'},{function:'',dna:'ACGT'},{function:'x',dna:'ACGZ'}],validationPairs:[{function:'v',dna:'A'}]}));
 assert.equal(summary.pairCount,3);
 assert.ok(summary.problems.some(problem=>problem.startsWith('2 examples need')));
 assert.deepEqual(summary.tasks,['ok','x']);
});

test('the checklist names every remaining step and only reports ready when all are met',()=>{
 const blank=generationChecklist({});
 assert.equal(blank.ready,false);
 assert.equal(blank.summary,'2 things left before this can run.');
 assert.deepEqual(blank.items.map(item=>item.state),['todo','todo','done']);

 const ready=generationChecklist({modelId:'m',modelChoices:1,functionText:'a plasmid',temperatureReady:true});
 assert.equal(ready.ready,true);
 assert.equal(ready.summary,'Everything needed is ready.');
 assert.ok(ready.items.every(item=>item.state==='done'));

 const one=generationChecklist({modelId:'m',modelChoices:1,functionText:'',temperatureReady:true});
 assert.equal(one.summary,'One thing left: describe the dna you want.');
});

test('an ambiguous or vanished model selection is explained, not just refused',()=>{
 assert.match(generationChecklist({modelId:'m',modelChoices:2}).items[0].detail,/More than one finished run/);
 assert.match(generationChecklist({modelId:'m',modelChoices:0}).items[0].detail,/no longer listed/);
});

test('a run in flight is reported as waiting rather than as a missing step',()=>{
 const checklist=generationChecklist({modelId:'m',modelChoices:1,functionText:'x',blockedReason:'Model run 7 is training.'});
 const blocked=checklist.items.at(-1);
 assert.equal(blocked.state,'blocked');
 assert.equal(blocked.detail,'Model run 7 is training.');
 assert.equal(checklist.ready,false);
});

test('the step rail keeps the original action names and adds a plain-language caption',async()=>{
 assert.deepEqual(MODEL_STEPS.map(step=>step.label),['Use pretrained','Train','Generate']);
 assert.ok(MODEL_STEPS.every(step=>step.summary.length>30));
 const panel=await readFile(new URL('../src/TrainingPanel.jsx',import.meta.url),'utf8');
 assert.ok(panel.includes('>{step.label}</button>'),'the button label must stay the recorded action name');
 assert.ok(panel.includes('className="model-step-summary"'),'the caption belongs outside the button');
 assert.ok(panel.includes('role="group" aria-label="Model task"'),'the task group keeps its original role and name');
});

test('the panel shows the dataset summary and readiness list, and folds recovery away',async()=>{
 const panel=await readFile(new URL('../src/TrainingPanel.jsx',import.meta.url),'utf8');
 assert.ok(panel.includes('<DatasetSummaryCard summary={datasetSummary(config)}/>'));
 assert.ok(panel.includes('<ReadinessChecklist checklist={generationReadiness}/>'));
 assert.ok(panel.includes('function ReadinessChecklist(')&&panel.includes('function DatasetSummaryCard('),'both live in this file, so the panel has no child import to resolve');
 assert.ok(panel.includes('<details className="generation-records" open={Boolean(generationRecovery||generationInventory.length'),'recorded state must open the fold rather than hide it');
 assert.ok(panel.indexOf('className="generation-records"')<panel.indexOf('data-model-task="generate"'),'recovery collapses above the form it used to bury');
 for(const label of ['Run pretrained model','Start supervised fine-tuning','Generate DNA'])assert.ok(panel.includes(label),label+' must still be the action');
});
