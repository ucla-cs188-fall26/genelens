import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSketchPreparation,readSketchPreparation,makeSketchSubmission,sameSketchBaseline,sketchAcknowledgementMatches,sketchPayloadDigest,sketchJournalMatches} from '../shared/sketch-preparation-draft.js';

const identity={workspaceId:'A',userId:'u'},baseline=()=>({genome:'custom',chrom:'local',start:100,sequenceRevisionId:'r1',sourceVersion:null,range:{start:2,end:4},strand:'+',shape:'pen',color:'#123456'});
const numeric=(generation=0)=>({draftId:'draft',generation,text:'bad points retained verbatim',baseline:baseline()});
const note=()=>({draftId:'note',generation:0,variant:'note',text:'Original viewport note',position:[.2,.3],anchor:{genome:'custom',chrom:'local',sceneLevel:'sequence',center:105,span:72},color:'#123456'});
test('versioned sketch preparation retains raw numeric text and exact original viewport anchor without DNA',()=>{
 for(const [kind,draft] of [['numeric-points',numeric()],['viewport-note',note()]]){const record=makeSketchPreparation(identity,kind,draft);assert.deepEqual(readSketchPreparation(JSON.parse(JSON.stringify(record)),identity,kind),{status:'known',record});assert.deepEqual(record.draft,draft);assert.equal(JSON.stringify(record).includes('sequence":"'),false);}
 assert.equal(sameSketchBaseline(baseline(),baseline()),true);assert.equal(sameSketchBaseline(baseline(),{...baseline(),range:{start:3,end:4}}),false);
});
test('absent is distinct from malformed, unknown schema and foreign actor/workspace',()=>{
 assert.deepEqual(readSketchPreparation(null,identity,'numeric-points'),{status:'absent'});
 const record=makeSketchPreparation(identity,'numeric-points',numeric());for(const value of [{schema:'future'},'raw unknown',[],{...record,draft:{...numeric(),generation:-1}},makeSketchPreparation({...identity,userId:'other'},'numeric-points',numeric()),makeSketchPreparation({...identity,workspaceId:'B'},'numeric-points',numeric())]){const result=readSketchPreparation(value,identity,'numeric-points');assert.equal(result.status,'unknown');assert.equal(result.raw,value);}
});
test('strict schema rejects arbitrary payload/DNA fields, malformed anchors and oversized records',()=>{
 for(const invalid of [{...numeric(),sequence:'ACGT'},{...numeric(),baseline:{...baseline(),sequence:'ACGT'}},{...numeric(),baseline:{...baseline(),range:{start:4,end:2}}},{...numeric(),text:'x'.repeat(262145)}])assert.throws(()=>makeSketchPreparation(identity,'numeric-points',invalid));
 for(const invalid of [{...note(),position:[NaN,.2]},{...note(),anchor:{...note().anchor,span:0}},{...note(),text:'x'.repeat(201)}])assert.throws(()=>makeSketchPreparation(identity,'viewport-note',invalid));
 assert.throws(()=>makeSketchPreparation({workspaceId:'A',userId:''},'viewport-note',note()));
});
test('submission references are bounded metadata tied to actor, type and exact logical draft, never another request ledger',()=>{
 const metadata={operationId:'op',draftId:'draft',generation:0,payloadDigest:'a'.repeat(64)},submission=makeSketchSubmission(identity,'numeric-points',metadata);assert.equal(submission.type,'annotation');assert.equal(submission.userId,'u');assert.equal(submission.workspaceId,'A');assert.equal(submission.status,'submitted');assert.equal(Object.hasOwn(submission,'payload'),false);
 assert.throws(()=>makeSketchSubmission(identity,'numeric-points',{...metadata,payload:{sequence:'ACGT'}}));
 const claims=Array.from({length:200},(_,index)=>makeSketchSubmission(identity,'numeric-points',{...metadata,operationId:'op'+index,generation:index}));assert.equal(makeSketchPreparation(identity,'numeric-points',numeric(),claims).submissions.length,200);assert.throws(()=>makeSketchPreparation(identity,'numeric-points',numeric(),[...claims,{...claims[0],operationId:'extra'}]));assert.throws(()=>makeSketchPreparation(identity,'numeric-points',numeric(),[claims[0],claims[0]]));
});
test('inline highlight shares the protocol but cannot mistake another annotation subtype for its ACK',()=>{
 const {shape,...inlineBaseline}=baseline(),draft={draftId:'inline',generation:0,text:'Name',baseline:inlineBaseline},record=makeSketchPreparation(identity,'inline-highlight',draft),submission=makeSketchSubmission(identity,'inline-highlight',{operationId:'inline-op',draftId:'inline',generation:0,payloadDigest:'a'.repeat(64)});assert.equal(readSketchPreparation(record,identity,'inline-highlight').status,'known');
 for(const kind of [undefined,'highlight'])assert.equal(sketchAcknowledgementMatches(submission,'inline-highlight',{workspaceId:'A',event:{id:'inline-op',type:'annotation',userId:'u',payload:{...(kind?{kind}:{})}}}),true);
 for(const kind of ['pin','locus-sketch','text',null])assert.equal(sketchAcknowledgementMatches(submission,'inline-highlight',{workspaceId:'A',event:{id:'inline-op',type:'annotation',userId:'u',payload:{kind}}}),false);
 assert.throws(()=>makeSketchPreparation(identity,'inline-highlight',{...draft,text:'x'.repeat(201)}));assert.throws(()=>makeSketchPreparation(identity,'inline-highlight',{...draft,baseline:baseline()}));
});
test('digest binds the original canonical journal payload, not server-transformed ACK payload',()=>{
 const payload={kind:'locus-sketch',start:2,end:4,points:[[0,0,0],[1,1,0]]},metadata={operationId:'op',draftId:'draft',generation:0,payloadDigest:sketchPayloadDigest(payload)},submission=makeSketchSubmission(identity,'numeric-points',metadata),request={id:'op',type:'annotation',workspaceId:'A',userId:'u',revision:3,payload};
 assert.equal(sketchPayloadDigest({end:4,points:payload.points,start:2,kind:'locus-sketch'}),metadata.payloadDigest);assert.equal(sketchJournalMatches(submission,'numeric-points',{status:'queued',request}),true);assert.equal(sketchJournalMatches(submission,'numeric-points',{status:'queued',request:{...request,payload:{...payload,end:5}}}),false);assert.equal(sketchAcknowledgementMatches(submission,'numeric-points',{workspaceId:'A',event:{id:'op',type:'annotation',userId:'u',payload:{kind:'locus-sketch',anchor:{kind:'interval',start:2,end:4,revision:'server-generated'}}}}),true);
});
test('viewport stroke preparation retains exact full geometry without dummy note fields or submission payload copies',()=>{
 const stroke={draftId:'stroke',generation:0,variant:'stroke',points:[[.1,.2],[.3,.4],[.5,.6]],anchor:note().anchor,color:note().color},record=makeSketchPreparation(identity,'viewport-note',stroke);assert.deepEqual(record.draft.points,stroke.points);assert.equal(Object.hasOwn(record.draft,'text'),false);assert.equal(Object.hasOwn(record.draft,'position'),false);assert.equal(readSketchPreparation(JSON.parse(JSON.stringify(record)),identity,'viewport-note').status,'known');
 assert.doesNotThrow(()=>makeSketchPreparation(identity,'viewport-note',{...stroke,points:[[.1,.2]]}));for(const points of [[],Array(1025).fill([.1,.2]),[[1.1,0]],[[0,NaN]],[[0,0,0]]])assert.throws(()=>makeSketchPreparation(identity,'viewport-note',{...stroke,points}));assert.throws(()=>makeSketchPreparation(identity,'viewport-note',{...stroke,text:'dummy'}));const {variant,...ambiguous}=note();assert.equal(readSketchPreparation({...record,draft:ambiguous},identity,'viewport-note').status,'unknown');
});
