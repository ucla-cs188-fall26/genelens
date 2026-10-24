import test from 'node:test';
import assert from 'node:assert/strict';
import {historyEventSummaries,recordedActionLabels} from '../shared/history-action-presentation.js';
import {PROJECT_EVENT_TYPES} from '../shared/import-format.js';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
const track=(version='A',scaleLock)=>({id:'same-id',source:'SIMULATED',sourceVersion:version,type:'bigWig',label:'SIMULATED signal',units:'fixture units',...(scaleLock?{scaleLock}:{})});
const record=(revision,type,payload)=>({id:'event-'+revision,revision,type,payload});
const labels=(initial,events)=>historyEventSummaries({initial,events}).map(row=>row.label);

test('the canonical action inventory has readable record labels, with an honest unknown fallback',()=>{
 assert.deepEqual(new Set(Object.keys(recordedActionLabels)),PROJECT_EVENT_TYPES);
 assert.deepEqual(labels({tracks:[]},[record(1,'future-action',{})]),['recorded a workspace change']);
 for(const type of ['analysis','training','generation','research'])assert.match(recordedActionLabels[type],/^recorded /);
});

test('exact recorded source headers separate scale changes, replacements and new sources already containing a scale',()=>{
 const a=track(),scaled=track('A',[0,8]),b=track('B',[0,9]);
 assert.deepEqual(labels({tracks:[]},[record(1,'track',scaled),record(2,'track',b),record(3,'track',track('B',[-1,9]))]),['added an evidence source','updated an evidence source','changed a source scale']);
 assert.deepEqual(labels({tracks:[a]},[record(1,'track',a)]),['updated an evidence source']);
});

test('source A→B→A, removal, nested transaction and load/restore follow actual chronological header state',()=>{
 const events=[record(1,'track',track()),record(2,'track',track('B')),record(3,'track',track()),record(4,'removeTrack',{id:'same-id'}),record(5,'track',track()),record(6,'batch',{actions:[{type:'removeTrack',payload:{id:'same-id'}},{type:'track',payload:track('B')}]}),record(7,'track',track('B',[0,9])),record(8,'load',{tracks:[]}),record(9,'track',track()),record(10,'restore',{state:{tracks:[track('C')]}}),record(11,'track',track('C',[0,9]))];
 const result=labels({tracks:[]},events);
 assert.equal(result.length,events.length);assert.deepEqual(result.slice(0,7),['added an evidence source','updated an evidence source','updated an evidence source','removed an evidence source','added an evidence source','recorded an operation transaction','changed a source scale']);
 assert.equal(result[8],'added an evidence source');assert.equal(result[10],'changed a source scale');
});

test('unknown/pruned prefix, missing initial catalog and duplicate identities do not invent an addition or scale',()=>{
 for(const initial of [null,{}, {tracks:[track(),track()]}])assert.deepEqual(labels(initial,[record(1,'track',track('A',[0,8]))]),['changed an evidence source']);
 assert.deepEqual(labels({tracks:[]},[record(7,'track',track())]),['changed an evidence source']);
 const first=record(1,'track',track()),duplicate={...record(2,'track',track('A',[0,8])),id:first.id};
 assert.equal(labels({tracks:[]},[first,duplicate])[1],'changed an evidence source');
});

test('import restoration is labelled as restoration only when source absence is established',()=>{
 const imported={...track(),source:'User import'},initial=initialState(),before=applyAction(initial,record(1,'track',imported)),removed=record(2,'removeTrack',{id:imported.id}),inverse=inverseAction(before,removed),after=applyAction(before,removed),restored={...inverse,id:'restored',revision:1};
 assert.equal(restored.importRestore.schema,1);assert.equal(applyAction(after,restored).tracks[0].source,'User import');
 assert.deepEqual(labels(after,[restored]),['restored an evidence source']);assert.deepEqual(labels(null,[restored]),['changed an evidence source']);
 for(const importRestore of [null,false,{}, {schema:1},{...restored.importRestore,schema:2},{...restored.importRestore,index:-1}])assert.deepEqual(labels(after,[{...restored,importRestore}]),['changed an evidence source']);
});

test('metadata fold does not read DNA, feature payloads or accessor source fields and does not mutate records',()=>{
 const a=track(),b=track('A',[0,8]);
 for(const item of [a,b])Object.defineProperty(item,'features',{get(){throw Error('feature payload read');}});
 const initial={tracks:[a]};Object.defineProperty(initial,'sequence',{get(){throw Error('DNA read');}});
 const event=record(1,'track',b),snapshot=Object.getOwnPropertyDescriptors(b);
 assert.deepEqual(labels(initial,[event]),['changed a source scale']);assert.deepEqual(Object.getOwnPropertyDescriptors(b),snapshot);
 const accessor=track();Object.defineProperty(accessor,'source',{get(){throw Error('source getter called');}});
 assert.deepEqual(labels({tracks:[accessor]},[event]),['changed an evidence source']);
});

test('UI-shaped array lock changes and Automatic removal are scale changes; legacy object shapes remain unknown',()=>{
 assert.deepEqual(labels({tracks:[track('A',[-2,2])]},[record(1,'track',track('A',[-4,4])),record(2,'track',track())]),['changed a source scale','changed a source scale']);
 assert.deepEqual(labels({tracks:[track('A',{min:-2,max:2})]},[record(1,'track',track('A',{min:-4,max:4}))]),['updated an evidence source']);
});
