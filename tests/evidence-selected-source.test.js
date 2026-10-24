import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceDependencySource,bindSelectedEvidenceRecord,readSelectedEvidenceDependency,EVIDENCE_DEPENDENCY_SOURCE} from '../shared/evidence-selected-source.js';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {evidenceRetrievalIdentity} from '../shared/evidence-retrieval-state.js';
import {createSelectionIntent,readSelectionIntent} from '../shared/selection-intent.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {transcriptContextModels,transcriptContextParts} from '../shared/transcript-context.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const intent={id:'presentation-alias',source:'UCSC',assembly:'hg38',hubUrl:'https://fixture.test/hub',catalogId:'catalog',sourceTrack:'provider',sourceSample:'sample-A',snapshotId:'snapshot-A',sourceVersion:'requested-v1',schemaVersion:'schema1',kind:'signal',sample:'display-sample',aggregation:'mean'};
function fixture(run){const sessionToken={},ledger=createEvidenceResourceLedger({actorId:'actor',sessionToken,isCurrent:()=>true,capacity:zero,foregroundReserve:zero}),selection=createSelectionIntent();let receipt=0,read=true;const sourceOwner={isCurrent:()=>receipt===0},scope={actorId:'actor',sessionToken,workspaceId:'workspace',isCurrent:()=>read,selectionToken:selection.capture(),selectionCurrent:selection.isCurrent},options={intent,assembly:'hg38',workspaceId:'workspace',actorId:'actor',sessionToken,ledger,isCurrent:()=>true,readScope:{workspaceId:'workspace',isCurrent:()=>read},sourceOwner};try{return run({ledger,selection,scope,options,retireSource:()=>{receipt++;},retireRead:()=>{read=false;}});}finally{ledger.dispose();}}

test('private source routing computes exact original canonical key and preserves every ordinary scientific payload field',()=>fixture(f=>{
 const token=createEvidenceDependencySource(f.options),scientific={isCurrent:()=>true},record={id:'row',start:2,end:4,details:{unknown:[1,2]},[AUTOMATIC_PRESENTATION_GATE]:scientific},bound=bindSelectedEvidenceRecord(record,{[EVIDENCE_DEPENDENCY_SOURCE]:token});
 assert.notEqual(bound,record);assert.equal(bound.details,record.details);assert.equal(bound[AUTOMATIC_PRESENTATION_GATE],scientific);assert.equal(record[EVIDENCE_DEPENDENCY_SOURCE],undefined);const dependency=readSelectedEvidenceDependency(bound,f.scope);assert.deepEqual(dependency.sourceKeys,[JSON.stringify([evidenceRetrievalIdentity(intent,'hg38','workspace'),evidenceSourceIdentity(intent)])]);assert.equal(dependency.isCurrent(),true);assert.equal(JSON.stringify(bound),JSON.stringify(record));assert.equal(JSON.stringify(token),'{}');
}));

test('public symbol JSON clone IDs and foreign actor session workspace cannot manufacture selected routing',()=>fixture(f=>{
 const token=createEvidenceDependencySource(f.options),selected=bindSelectedEvidenceRecord({id:'same',track:intent.id},{[EVIDENCE_DEPENDENCY_SOURCE]:token});
 for(const candidate of [JSON.parse(JSON.stringify(selected)),{...selected,[EVIDENCE_DEPENDENCY_SOURCE]:{}},{id:'same',track:intent.id,[Symbol('biolens-evidence-dependency-source')]:token}])assert.equal(readSelectedEvidenceDependency(candidate,f.scope),null);
 for(const patch of [{actorId:'other'},{sessionToken:{}},{workspaceId:'other'},{isCurrent:()=>false},{selectionCurrent:()=>false}])assert.equal(readSelectedEvidenceDependency(selected,{...f.scope,...patch}),null);
}));

test('source and selection receipt ABA retire captured routing before React without new biological authority',()=>fixture(f=>{
 const selected=bindSelectedEvidenceRecord({id:'row'},{[EVIDENCE_DEPENDENCY_SOURCE]:createEvidenceDependencySource(f.options)}),dependency=readSelectedEvidenceDependency(selected,f.scope);assert.equal(dependency.isCurrent(),true);f.selection.invalidate();assert.equal(dependency.isCurrent(),false);f.scope.selectionToken=f.selection.capture();const next=readSelectedEvidenceDependency(selected,f.scope);assert.equal(next.isCurrent(),true);assert.notEqual(next.token,dependency.token);f.retireSource();assert.equal(next.isCurrent(),false);assert.equal(readSelectedEvidenceDependency(selected,f.scope),null);assert.equal(bindSelectedEvidenceRecord({id:'new'},selected)[EVIDENCE_DEPENDENCY_SOURCE],undefined);
}));

test('full provider source and retrieval variants remain distinct while revoked READ cannot create or use routing',()=>fixture(f=>{
 const keys=[];for(const patch of [{},{hubUrl:'https://other.test/hub'},{sourceTrack:'other-provider'},{sourceSample:'sample-B'},{snapshotId:'snapshot-B'},{sourceVersion:'requested-v2'},{schemaVersion:'schema2'},{aggregation:'sum'}]){const token=createEvidenceDependencySource({...f.options,intent:{...intent,...patch}}),selected=bindSelectedEvidenceRecord({id:'same'},{[EVIDENCE_DEPENDENCY_SOURCE]:token});keys.push(readSelectedEvidenceDependency(selected,f.scope).sourceKeys[0]);}assert.equal(new Set(keys).size,keys.length);f.retireRead();assert.equal(createEvidenceDependencySource(f.options),null);assert.throws(()=>createEvidenceDependencySource({...f.options,readScope:{workspaceId:'foreign',isCurrent:()=>true}}),/READ scope/);
}));

test('source qualification cannot return a routing token when its final external predicate retires the actual ledger',()=>fixture(f=>{
 let first=true;const sourceOwner={isCurrent:()=>{if(first){first=false;f.ledger.dispose();return true;}return false;}};
 assert.equal(createEvidenceDependencySource({...f.options,sourceOwner}),null,'callback completion does not certify the ledger owner that it retired');
}));

test('selected qualification rechecks source after an external READ predicate retires its canonical receipt',()=>fixture(f=>{
 const selected=bindSelectedEvidenceRecord({id:'row'},{[EVIDENCE_DEPENDENCY_SOURCE]:createEvidenceDependencySource(f.options)});
 assert.equal(readSelectedEvidenceDependency(selected,{...f.scope,isCurrent:()=>{f.retireSource();return true;}}),null,'source retired during context check cannot produce current-only routing');
}));

test('reentrant stale selection callback cannot override the actual private selection generation',()=>fixture(f=>{
 const selected=bindSelectedEvidenceRecord({id:'row'},{[EVIDENCE_DEPENDENCY_SOURCE]:createEvidenceDependencySource(f.options)});
 assert.equal(readSelectedEvidenceDependency(selected,{...f.scope,selectionCurrent:()=>{f.selection.invalidate();return true;}}),null,'final callback-free generation check must observe reentrant selection retirement');
}));

test('direct selection receipt accepts only actual minted captures and reads no external token accessors',()=>{
 const selection=createSelectionIntent(),token=selection.capture();assert.deepEqual(Object.keys(token),['owner','generation']);assert.equal(readSelectionIntent(token),true);assert.equal(readSelectionIntent({...token}),false);assert.equal(readSelectionIntent(JSON.parse(JSON.stringify(token))),false);assert.equal(readSelectionIntent(new Proxy({}, {get(){throw Error('Direct check must not read external properties');}})),false);
 let seen;const set=selection.wrap(value=>{seen=value;assert.equal(readSelectionIntent(token),false);});set('next');assert.equal(seen,'next');const next=selection.capture();assert.equal(readSelectionIntent(next),true);selection.invalidate();assert.equal(readSelectionIntent(next),false);
});

test('actual canonical transcript models and parts inherit only their registered parent source without replacing scientific gate',()=>fixture(f=>{
 const token=createEvidenceDependencySource({...f.options,intent:{...intent,kind:'genes'}}),gate={isCurrent:()=>true},feature={id:'TX',name:'Gene',start:10,end:30,strand:'+',details:{transcriptModel:{id:'TX',status:'noncoding',strand:'+',exons:[{start:10,end:20},{start:25,end:30}]}}},track={...intent,kind:'genes',features:[feature],[EVIDENCE_DEPENDENCY_SOURCE]:token,[AUTOMATIC_PRESENTATION_GATE]:gate};
 const models=transcriptContextModels([track],{min:0,max:40});assert.equal(models.length,1);assert.equal(models[0][EVIDENCE_DEPENDENCY_SOURCE],token);assert.equal(models[0][AUTOMATIC_PRESENTATION_GATE],gate);const parts=transcriptContextParts(models[0]);assert.equal(parts.length,2);for(const part of parts){assert.equal(part[EVIDENCE_DEPENDENCY_SOURCE],token);assert.equal(part[AUTOMATIC_PRESENTATION_GATE],gate);assert.ok(readSelectedEvidenceDependency(part,f.scope));}assert.equal(feature[EVIDENCE_DEPENDENCY_SOURCE],undefined);
}));
