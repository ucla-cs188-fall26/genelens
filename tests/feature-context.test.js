import {retireDocumentOpenRead} from '../src/document-open-read.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolveFeatureContext} from '../shared/feature-context.js';
import {initialState,applyAction} from '../shared/model.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
function extract(start,end){const at=source.indexOf(start),stop=source.indexOf(end,at);assert.ok(at>=0,start);assert.ok(stop>at,end);return source.slice(at,stop);}
test('ordinary source context retains selected B assembly/chromosome instead of displayed A',()=>{
 const context=resolveFeatureContext({kind:'genes',genome:'hg19',chrom:'chr2',start:10,end:20},{genome:'hg38',chrom:'chr1'});
 assert.deepEqual([context.genome,context.chrom,context.start,context.end],['hg19','chr2',10,20]);const url=new URL(context.ucscURL);assert.equal(url.searchParams.get('db'),'hg19');assert.equal(url.searchParams.get('position'),'chr2:11-20');
});
test('ordinary malformed explicit identity is unavailable; absent identity alone uses current context',()=>{
 for(const genome of ['',{},null]){const feature={genome,chrom:'chr2',start:10,end:20};assert.equal(resolveFeatureContext(feature,{genome:'hg38',chrom:'chr1'}).status,'unavailable');}
 assert.equal(resolveFeatureContext({start:1,end:3},{genome:'hg38',chrom:'chr1'}).chrom,'chr1');assert.equal(resolveFeatureContext({genome:'hg38',chrom:'chr1',start:1,end:1}).status,'unavailable');
});
test('custom and working-project features never fabricate a UCSC reference mapping',()=>{
 let state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'ACGT',source:'SIMULATED'}});
 state=applyAction(state,{id:'insert',type:'edit',payload:{start:2,end:2,sequence:'TT'}});
 const projected=resolveFeatureContext({kind:'Selection',domain:'project',start:102,end:104},state);assert.equal(projected.domain,'project');assert.equal(projected.ucscURL,null);
 const custom=resolveFeatureContext({genome:'custom',chrom:'construct',start:2,end:4});assert.equal(custom.ucscURL,null);assert.equal(custom.external,false);
});
test('explicit reference anchors retain their canonical coordinates and identity',()=>{
 const context=resolveFeatureContext({start:1,end:2,genome:'hg38',chrom:'chr1',anchor:{domain:'reference',assembly:'hg19',contig:'chr11',start:500,end:520}},{genome:'custom',chrom:'A'});
 assert.deepEqual([context.genome,context.chrom,context.start,context.end],['hg19','chr11',500,520]);
 assert.equal(resolveFeatureContext({start:1,end:2,anchor:{domain:'reference',assembly:'hg19',contig:'chr11',start:null,end:520}}).status,'unavailable','Malformed declared anchor cannot borrow unrelated record coordinates');
});

test('unsupported or unmapped coordinate domains cannot become editable project intervals',()=>{
 for(const domain of ['unmapped','source-snapshot','unknown','']){
  const context=resolveFeatureContext({genome:'custom',chrom:'A',start:1,end:3,domain},{genome:'custom',chrom:'A'});
  assert.equal(context.status,'unavailable');assert.equal(context.ucscURL,undefined);
 }
});

test('local custom identifiers are not restricted by reference-browser identifier syntax',()=>{
 for(const chrom of ['record|sample:long-id','record_'+'a'.repeat(100)]){
  const feature={genome:'custom',chrom,start:1,end:3};
  const local=resolveFeatureContext(feature,{genome:'custom',chrom});assert.equal(local.status,'available');assert.equal(local.chrom,chrom);assert.equal(local.ucscURL,null);
  assert.equal(resolveFeatureContext({...feature,genome:'hg38',domain:'reference'}).status,'unavailable');
 }
});
const openBody=extract('  async function openInspectedFeature(){','  async function frameGene()');
function openFixture(patch={}){
 const calls=[],env={annotationInspection:null,historyIndex:null,draftPending:false,navigationPreviewRef:{current:null},selected:{kind:'genes',genome:'hg19',chrom:'chr2',start:10,end:20},state:{genome:'hg38',chrom:'chr1'},resolveFeatureContext,workRef:{current:{state:{genome:'custom',chrom:'A',start:0,sequence:'ACGT'}}},setNotice:value=>calls.push(['notice',value]),loadRegion:(...args)=>calls.push(['load',...args]),frameWorkingDNA:(...args)=>calls.push(['frame',...args]),setDockOpen:value=>calls.push(['dock',value]),...patch};
 return {calls,run:()=>Function('env',`with(env){${openBody};return openInspectedFeature();}`)(env)};
}
test('actual ordinary inspector open uses B while display is A and retains historical/draft/size/annotation barriers',async()=>{
 const f=openFixture();await f.run();assert.deepEqual(f.calls,[['load','hg19','chr2',10,20,12]]);
 for(const patch of [{historyIndex:1},{draftPending:true},{annotationInspection:{status:'unavailable'}},{navigationPreviewRef:{current:{}}},{selected:{genome:'hg19',chrom:'chr2',start:0,end:100001}}]){const blocked=openFixture(patch);await blocked.run();assert.equal(blocked.calls.some(x=>x[0]==='load'||x[0]==='frame'),false);}
});
test('actual ordinary inspector frames known local custom/project DNA without fetching unknown loci',async()=>{
 const f=openFixture({selected:{kind:'Selection',genome:'custom',chrom:'A',start:1,end:3}});await f.run();assert.equal(f.calls[0][0],'frame');assert.equal(f.calls.some(x=>x[0]==='load'),false);
 const missing=openFixture({selected:{genome:'custom',chrom:'B',start:1,end:3}});await missing.run();assert.deepEqual(missing.calls.map(x=>x[0]),['notice']);
});
const navigation=await readFile(new URL('../src/workspace-navigation.js',import.meta.url),'utf8');
const navigationLifecycle=navigation.slice(navigation.indexOf('const dispatchByController='),navigation.indexOf('// Only original controller')).replace(/^export /gm,'');
assert.ok(navigationLifecycle.includes('function retirePreparedNavigation'));
const loadBody=navigationLifecycle+navigation.slice(navigation.indexOf('  async function loadRegion('),navigation.indexOf('  async function navigate('));
function loadFixture(){
 const calls=[],pending=[],original={id:'A',owner:'other',revision:1,state:{...initialState(),sequence:'ACGT'}};
 // Legacy extraction exercises the ordinary API branch; native birth ownership has separate mounted/API coverage.
 const env={publicationOwner:undefined,historyIndex:null,user:{id:'u'},workRef:{current:original},statusIdentity:{current:{userId:'u'}},committedDraftAcceptance:{current:{historyIndex:null}},loadGeneration:{current:4},viewTimer:{current:null},gestureSamples:{current:[]},viewDirty:{current:false},setNotice:value=>calls.push(['notice',value]),refreshList:async()=>{},accept:value=>{calls.push(['accept',value]);env.workRef.current=value;env.loadGeneration.current++;},api:(...args)=>new Promise((resolve,reject)=>pending.push({args,resolve,reject})),action:async(type,payload)=>{calls.push(['action',type,payload]);env.workRef.current={...env.workRef.current,state:applyAction(env.workRef.current.state,{id:'loaded',type,payload})};}};
 for(const name of ['previewNavigation','finishNavigation','setBusy','setStream','setSelected','setRange','fail'])env[name]=(...args)=>calls.push([name,...args]);
 env.retireDocumentOpenRead=retireDocumentOpenRead;env.documentOpenRead={current:null};env.navigationPreviewRef={current:null};env.sourceIntentContextOwned=false;env.readCommittedDraftAcceptance=()=>env.committedDraftAcceptance.current;return {env,calls,pending,run:()=>Function('env',`with(env){${loadBody};return loadRegion('hg19','chr2',10,20,12);}`)(env)};
}
test('actual loadRegion supersedes before creation and ignores stale created copies/errors without deleting them',async()=>{
 for(const mode of ['navigation','account','history']){
  const f=loadFixture(),p=f.run();assert.equal(f.pending[0].args[0],'/workspaces');assert.equal(f.env.loadGeneration.current,5);
  if(mode==='navigation')f.env.loadGeneration.current++;if(mode==='account')f.env.statusIdentity.current.userId='other';if(mode==='history')f.env.committedDraftAcceptance.current.historyIndex=1;
  f.pending[0].resolve({id:'created',state:initialState()});await p;assert.equal(f.calls.some(x=>x[0]==='accept'||x[0]==='previewNavigation'||x[0]==='fail'),false);assert.equal(f.pending.length,1);
 }
 const historical=loadFixture();historical.env.historyIndex=2;await historical.run();assert.equal(historical.pending.length,0);
});
test('actual viewer feature open creates own copy, reconciles accepted generation and late load errors cannot affect another owner',async()=>{
 const emptyViewer=loadFixture();emptyViewer.env.workRef.current={...emptyViewer.env.workRef.current,roles:{u:'viewer'},state:{...initialState(),sequence:''}};const emptyRequest=emptyViewer.run();assert.equal(emptyViewer.pending[0].args[0],'/workspaces');emptyViewer.env.loadGeneration.current++;emptyViewer.pending[0].resolve({id:'retained-empty-copy',state:initialState()});await emptyRequest;
 const f=loadFixture(),p=f.run();f.pending[0].resolve({id:'copy',owner:'u',state:initialState()});await new Promise(resolve=>setImmediate(resolve));assert.equal(f.env.workRef.current.id,'copy');assert.equal(f.env.loadGeneration.current,6);assert.ok(f.pending[1].args[0].includes('genome=hg19'));assert.ok(f.pending[1].args[0].includes('chrom=chr2'));
 f.env.statusIdentity.current.userId='new';f.pending[1].reject(Error('old region error'));await p;assert.equal(f.calls.some(x=>x[0]==='fail'||x[0]==='action'),false);assert.equal(f.calls.filter(x=>x[0]==='accept').length,1);
 const good=loadFixture(),original=good.env.workRef.current,done=good.run();good.pending[0].resolve({id:'own-copy',owner:'u',state:initialState()});await new Promise(resolve=>setImmediate(resolve));
 good.pending[1].resolve({genome:'hg19',chrom:'chr2',start:10,end:20,sequence:'A'.repeat(10),source:'SIMULATED',tracks:[],warnings:[]});await done;
 assert.equal(good.env.workRef.current.id,'own-copy');assert.deepEqual([good.env.workRef.current.state.genome,good.env.workRef.current.state.chrom,good.env.workRef.current.state.sequence],['hg19','chr2','A'.repeat(10)]);assert.equal(original.state.sequence,'ACGT');assert.equal(good.calls.filter(x=>x[0]==='action').length,1);assert.deepEqual(good.calls.find(x=>x[0]==='finishNavigation'),['finishNavigation',6]);
 assert.ok(good.pending[2].args[0].includes('tracks=true'));good.env.statusIdentity.current.userId='new';good.pending[2].reject(Error('obsolete optional tracks'));await new Promise(resolve=>setImmediate(resolve));assert.equal(good.calls.some(x=>x[0]==='fail'),false);
});
