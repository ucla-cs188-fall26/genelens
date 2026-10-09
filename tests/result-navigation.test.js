import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveResultNavigation,motifNavigationTargets} from '../shared/result-navigation.js';
import {captureRunCoordinateMap} from '../shared/run-coordinate-map.js';
import {createAnalysisRun,genomicRunTarget} from '../shared/analysis-run.js';
import {sequenceRevision,reviseSequence} from '../shared/coordinate-model.js';
const initial={genome:'hg38',chrom:'chr11',start:100,sequence:'ACGTACGT',reference:'ACGTACGT'};
const state={...initial,sequenceRevision:sequenceRevision(initial,'r1')};
const reference={assembly:'hg38',contig:'chr7',start0:100,end0:120,coordinateDomain:'reference'};
test('explicit reference navigation keeps source identity and has no document mutation',()=>{
 const before=structuredClone(state),plan=resolveResultNavigation({target:reference,state,workspaceId:'A'});
 assert.equal(plan.kind,'reference-browse');assert.equal(plan.contig,'chr7');assert.deepEqual(plan.intervals,[{start:100,end:120}]);assert.deepEqual(state,before);
 for(const patch of [{coordinateDomain:undefined},{assembly:'custom'},{assembly:''},{contig:' chr7'},{start0:NaN},{start0:1.2},{end0:100},{end0:Infinity}])assert.equal(resolveResultNavigation({target:{...reference,...patch},state,workspaceId:'A'}).kind,'unavailable');
});
test('compatible project targets and typed boundaries frame only their owning document',async()=>{
 const run=await createAnalysisRun({module:'motif',input:{pattern:'AC'},state,workspaceId:'A'}),target=genomicRunTarget(run,102,104);
 assert.equal(resolveResultNavigation({target,run,state,workspaceId:'A'}).kind,'local-frame');
 assert.equal(resolveResultNavigation({target,run,state,workspaceId:'A',draftPending:true}).kind,'source-snapshot','unacknowledged draft cannot make prior run current');
 assert.equal(resolveResultNavigation({target,run,state,workspaceId:'B'}).kind,'unavailable');
 assert.equal(resolveResultNavigation({target:{...target,end0:109},run,state,workspaceId:'A'}).kind,'unavailable');
 assert.equal(resolveResultNavigation({target:genomicRunTarget(run,108,108),run,state,workspaceId:'A'}).view.center,108);
 assert.equal(resolveResultNavigation({target:{...reference,kind:'boundary',end0:100},state,workspaceId:'A'}).view.center,100);
});
test('new immutable map preserves insertions and split original reference context',async()=>{
 const edit={start:3,end:3,sequence:'TT'},edited={...state,sequence:'ACGTTTACGT',sequenceRevision:reviseSequence(state,edit,'r2')};
 const run=await createAnalysisRun({module:'motif',input:{pattern:'T'},state:edited,workspaceId:'A'}),target=genomicRunTarget(run,102,107);
 assert.equal(Object.isFrozen(run.source.coordinateMap.segments),true);
 assert.equal(resolveResultNavigation({target,run,state,workspaceId:'A'}).kind,'source-snapshot');
 const plan=resolveResultNavigation({target,run,state,workspaceId:'A',mappedReferenceContext:true});
 assert.equal(plan.kind,'reference-browse');assert.deepEqual(plan.intervals,[{start:102,end:103},{start:103,end:105}]);assert.equal(plan.unmappedBases,2);assert.match(plan.reason,/not the original edited sequence/);
 assert.equal(resolveResultNavigation({target:genomicRunTarget(run,103,105),run,state,workspaceId:'A',mappedReferenceContext:true}).kind,'unavailable');
 assert.equal(resolveResultNavigation({target:genomicRunTarget(run,103,105),run,state,workspaceId:'A'}).kind,'source-snapshot');
 const legacy={...run,source:{...run.source,coordinateMap:undefined}};assert.equal(resolveResultNavigation({target,run:legacy,state,workspaceId:'A'}).kind,'source-snapshot');assert.equal(resolveResultNavigation({target,run:legacy,state,workspaceId:'A',mappedReferenceContext:true}).kind,'unavailable');
});
test('replay never browses and does not frame reference positions on edited geometry',async()=>{
 assert.equal(resolveResultNavigation({target:reference,state,workspaceId:'A',historyIndex:0}).kind,'unavailable');
 const local={...reference,contig:'chr11',start0:100,end0:104};
 assert.equal(resolveResultNavigation({target:local,state,workspaceId:'A',historyIndex:0}).kind,'local-frame');
 assert.equal(resolveResultNavigation({target:local,state:{...state,sequence:'TT'+state.sequence},workspaceId:'A',historyIndex:0}).kind,'unavailable');
 const run=await createAnalysisRun({module:'motif',input:{pattern:'A'},state,workspaceId:'A'});
 assert.equal(resolveResultNavigation({target:genomicRunTarget(run,101,103),run,state,workspaceId:'A',historyIndex:0}).kind,'local-frame');
});
test('map capture rejects malformed/unsupported provenance without fabricating legacy maps',()=>{
 assert.equal(captureRunCoordinateMap(initial).status,'unavailable');
 for(const revision of [{...state.sequenceRevision,id:null},{...state.sequenceRevision,schema:'other'},{...state.sequenceRevision,segments:[{...state.sequenceRevision.segments[0],orientation:'-'}]},{...state.sequenceRevision,reference:{...state.sequenceRevision.reference,start:Number.MAX_SAFE_INTEGER}}])assert.equal(captureRunCoordinateMap({...state,sequenceRevision:revision}).status,'unavailable');
});
test('motif location uses validated immutable executed input and oriented hit, not current currency',async()=>{
 const run={...await createAnalysisRun({module:'motif',input:{sequence:state.sequence,pattern:'AC'},state,workspaceId:'A'}),status:'completed'};
 const result={status:'completed',hits:[{start:0,end:2,strand:'+',sequence:'AC'},{start:0,end:2,strand:'-',sequence:'GT'},{start:0,end:2,strand:'-',sequence:'AC'}]};
 assert.equal(motifNavigationTargets(run,result).length,2);
 assert.equal(motifNavigationTargets({...run,inputs:{...run.inputs,sequence:'TTTTTTTT'}},result).length,0);
 assert.equal(motifNavigationTargets({...run,status:'failed'},result).length,0);
 const target=motifNavigationTargets(run,result)[0];assert.equal(resolveResultNavigation({target,run,state:{...state,sequence:'TTTTTTTT'},workspaceId:'A'}).kind,'source-snapshot');
});
