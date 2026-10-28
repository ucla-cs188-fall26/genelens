import test from 'node:test';
import assert from 'node:assert/strict';
import {guideResultPosition,isGuideResultKind} from '../shared/guide-result-presentation.js';
import {discoverGuides} from '../server/optimization.js';
import {reverseComplement,initialState} from '../shared/model.js';
import {guidesMatchWorkspace} from '../src/annotation-provenance.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';

for(const kind of ['population-crispr','crispr','minimal-guides','multiplex-crispr'])test(`${kind} declares site-start display without interpreting legacy or granting source applicability`,()=>{
 const site='AC'.repeat(10)+'AGG',guide=discoverGuides(reverseComplement(site),1000,'target','SIMULATED-source').find(row=>row.strand==='-');assert.ok(guide);assert.equal(guide.positionMeaning,'site-start');assert.equal(guide.position,1000);assert.equal(guide.guideInterval.start,1003);const before=structuredClone(guide);
 assert.equal(guideResultPosition(kind,guide).label,'Declared site start: base 1001 (SIMULATED-source)');assert.equal(guideResultPosition(kind,{...guide,position:0}).label,'Declared site start: base 1 (SIMULATED-source)');assert.equal(guideResultPosition(kind,{position:0}).label,'Position convention undeclared');assert.equal(guideResultPosition(kind,{position:0,positionMeaning:'guide-start'}).label,'Declared position convention not interpreted');assert.equal(guideResultPosition(kind,{position:-1,positionMeaning:'site-start'}).label,'Declared site-start position unavailable');assert.equal(guideResultPosition(kind,{position:Number.MAX_SAFE_INTEGER,positionMeaning:'site-start'}).label,'Declared site-start position unavailable');
 assert.equal(guidesMatchWorkspace([guide],null,{genome:'custom'}),false);assert.deepEqual(guide,before);assert.equal(isGuideResultKind(kind),true);
});
test('non-guide positions, absent fields and primitive selected IDs retain existing renderer paths',()=>{
 for(const kind of ['primer','multiplex-pcr','sequencing','variant-panel','regulatory','knockout']){assert.equal(guideResultPosition(kind,{position:0,positionMeaning:'site-start'}),null);assert.equal(isGuideResultKind(kind),false);}
 assert.equal(guideResultPosition('crispr','gene-id'),null);assert.equal(guideResultPosition('crispr',{}),null);
});
test('actual optimizer shows typed site versus undeclared legacy convention while immutable export and original3D refusal stay intact',async()=>{
 const prior=globalThis.localStorage,data=new Map();globalThis.localStorage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
 const actor='guide-position-display',workspaceId='guide-position-display-work',kind='crispr',selected=[{id:'typed',position:0,positionMeaning:'site-start',chrom:'SIMULATED-source',sequence:'A'.repeat(20),pam:'AGG',strand:'-'},{id:'legacy',position:17}],input={targets:['target'],candidates:selected},result={status:'Optimal',feasible:true,selected,solver:'SIMULATED recorded output; no solver execution in this mounted test'},manifest=finishAnalysisRun(await createAnalysisRun({module:kind,input,workspaceId,scope:'scenario'})),downloads=[],before=structuredClone({input,result,manifest});
 activateWorkspaceFieldActor(actor);const entry=field=>workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,field,null);for(const [field,value]of Object.entries({input:JSON.stringify(input),result,resultInput:input,resultSource:null,runManifest:manifest}))workspaceFieldStore.set(entry(field),value);workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization','ownership:'+kind,{}),{$dataset:'user-supplied'});
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state:{...initialState(),genome:'custom',chrom:'workspace',sequence:'ACGT',reference:'ACGT',analyses:[]},onError(){throw Error('Unexpected display error');}},{initialFields:{kind},download:(...args)=>downloads.push(args),api:async(_path,body)=>{if(body!==undefined)throw Error('Display must not submit a scientific job');return {runs:[]};},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  assert.ok(f.find(node=>node.type==='div'&&text(node).includes('Declared site start: base 1 (SIMULATED-source)')));assert.ok(f.find(node=>node.type==='div'&&text(node).includes('Position convention undeclared')));assert.ok(f.find(node=>node.type==='summary'&&text(node)==='Native supplied guide record'));const view=f.find(node=>node.type==='button'&&text(node).includes('View selected CRISPR guides in 3D'));assert.equal(view.props.disabled,true);
  await f.act(async()=>f.find(node=>node.type==='button'&&node.props['aria-label']==='Export solution').props.onClick());const exported=JSON.parse(downloads.at(-1)[1]);assert.deepEqual(exported.input,input);assert.deepEqual(exported.result,result);assert.equal(exported.manifest.id,manifest.id);assert.equal(exported.result.selected[0].position,0);assert.equal(exported.result.selected[1].position,17);
 });assert.deepEqual({input,result,manifest},before);}finally{activateWorkspaceFieldActor(null);if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});
