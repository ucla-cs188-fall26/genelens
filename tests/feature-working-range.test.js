import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {featureWorkingRange} from '../shared/feature-working-range.js';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';
import {projectImportedTracks,partitionImportedRecords} from '../shared/import-source-context.js';
import {customGeneOverview} from '../shared/custom-gene-overview.js';
import {parseImport} from '../shared/import-format.js';
import {createWorkspaceAnnotationCommands} from '../src/workspace-annotation-commands.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {resolveFeatureContext} from '../shared/feature-context.js';
import {readFile} from 'node:fs/promises';

const loaded=()=>applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'ACGTACGT',source:'SIMULATED',tracks:[]}});
function fixture(){
 const state=loaded(),work={id:'A',owner:'u',state},calls=[],input={state,work,user:{id:'u'},historyIndex:null,annotationFormIntent:{current:0},selectionIntent:createSelectionIntent(),captureModalSession:()=>1,isCurrentModalSession:()=>true,loadGeneration:{current:0},workRef:{current:work},statusIdentity:{current:{userId:'u'}},committedDraftAcceptance:{current:{historyIndex:null}},socket:{current:{readyState:1,send:value=>calls.push(['cursor',JSON.parse(value)])}},action:(type,payload)=>{calls.push([type,payload]);work.state=applyAction(work.state,{id:'selection',type,payload});return Promise.resolve();}};
 for(const name of ['setSelected','setPropertiesOpen','setRange','setEditSequence'])input[name]=value=>calls.push([name,value]);
 return {state,work,input,calls,commands:()=>createWorkspaceAnnotationCommands(input)};
}
test('actual command inspects foreign same-number records without rebinding working DNA and preserves source through model edit',()=>{
 const f=fixture(),record={genome:'hg19',chrom:'chr1',start:101,end:103,name:'Foreign gene'};f.commands().selectFeature(record);
 assert.equal(f.calls.find(call=>call[0]==='setSelected')[1],record);assert.equal(f.calls.some(call=>['setRange','setEditSequence','cursor'].includes(call[0])),false);
 assert.deepEqual(f.work.state.selection.sourceContext,{domain:'reference',genome:'hg19',chrom:'chr1',start:101,end:103,sourceVersion:null,inspectionOnly:true});
 const edited=applyAction(f.work.state,{id:'edit',type:'edit',payload:{start:0,end:0,sequence:'TT'}});assert.equal(edited.sequence,'TTACGTACGT');assert.deepEqual(edited.selection,f.work.state.selection);
});
test('legacy compatible local records bind exact editor text while stale callbacks cannot adopt newer owners or sources',()=>{
 const f=fixture(),commands=f.commands();commands.selectFeature({name:'Local',start:101,end:103});assert.deepEqual(f.calls.find(call=>call[0]==='setRange')[1],{start:1,end:3});assert.equal(f.calls.find(call=>call[0]==='setEditSequence')[1],'CG');
 for(const change of [g=>g.input.loadGeneration.current++,g=>g.input.statusIdentity.current.userId='other',g=>g.input.workRef.current={...g.work,id:'B'},g=>g.input.committedDraftAcceptance.current.historyIndex=0,g=>g.input.workRef.current={...g.work,owner:'other',roles:{u:'viewer'}},g=>g.input.workRef.current={...g.work,state:{...g.state,sequence:'TTTTTTTT'}}]){
  const g=fixture(),old=g.commands();change(g);old.selectFeature({name:'Old',start:101,end:103});assert.deepEqual(g.calls,[]);
 }
});
test('reference anchors use canonical edited mapping; disjoint, unmapped and explicit inspection ranges do not bind',()=>{
 const state=applyAction(loaded(),{id:'insert',type:'edit',payload:{start:2,end:2,sequence:'TT'}}),resolve=feature=>featureWorkingRange(feature,{workspaceId:'A',state});
 assert.deepEqual(resolve({domain:'reference',genome:'hg38',chrom:'chr1',start:103,end:105}),{start:5,end:7});
 assert.equal(resolve({domain:'reference',genome:'hg38',chrom:'chr1',start:101,end:104}),null);
 assert.equal(resolve({domain:'reference',kind:'Reference interval',genome:'hg38',chrom:'chr1',start:103,end:105}),null);
 assert.equal(resolve({genome:'hg19',chrom:'chr1',start:103,end:105}),null);assert.equal(resolve({start:103,end:105,mappingStatus:'unmapped'}),null);
 assert.equal(resolve({start:101,end:106,mappedSegments:[{start:101,end:102},{start:104,end:106}]}),null);
 assert.deepEqual(resolve({start:104,end:106,mappedSegments:[{start:104,end:106}]}),{start:4,end:6});
});
test('current displayed reference B remains inspectable while canonical working A and its editor are untouched',()=>{
 const f=fixture();f.input.state={...loaded(),genome:'hg19',chrom:'chr2',start:500,end:508,browsingReference:true};const record={domain:'reference',genome:'hg19',chrom:'chr2',start:501,end:503,name:'Browse B'};
 f.commands().selectFeature(record);assert.equal(f.calls.find(call=>call[0]==='setSelected')[1],record);assert.equal(f.calls.some(call=>['setRange','setEditSequence','cursor'].includes(call[0])),false);assert.equal(f.work.state.sequence,'ACGTACGT');assert.equal(f.work.state.selection.sourceContext.genome,'hg19');assert.equal(f.work.state.selection.sourceContext.chrom,'chr2');
});
test('saved annotation identity resolves canonical target rather than stale display numbers',()=>{
 const state=applyAction(loaded(),{id:'note',type:'annotation',payload:{start:2,end:4,label:'Note'}}),record=markAnnotationInspection({...state.annotations[0],start:999,end:1000},'A');
 assert.deepEqual(featureWorkingRange(record,{workspaceId:'A',state}),{start:2,end:4});assert.equal(featureWorkingRange(record,{workspaceId:'B',state}),null);
 const f=fixture();f.work.state=state;f.input.state=state;f.commands().selectFeature(record);assert.deepEqual(f.calls.find(call=>call[0]==='selection')[1],{start:102,end:104,name:'Note'});assert.deepEqual([f.work.state.selection.start,f.work.state.selection.end],[102,104]);
});
test('mapped reference command persists actual working coordinates and later project edits rebase that working target',()=>{
 const f=fixture(),state=applyAction(f.state,{id:'insert',type:'edit',payload:{start:2,end:2,sequence:'TT'}});f.work.state=state;f.input.state=state;
 f.commands().selectFeature({domain:'reference',genome:'hg38',chrom:'chr1',start:103,end:105,name:'Mapped'});assert.deepEqual(f.calls.find(call=>call[0]==='setRange')[1],{start:5,end:7});assert.equal(f.calls.find(call=>call[0]==='setEditSequence')[1],state.sequence.slice(5,7));assert.deepEqual(f.calls.find(call=>call[0]==='selection')[1],{start:105,end:107,name:'Mapped'});
 const edited=applyAction(f.work.state,{id:'next',type:'edit',payload:{start:0,end:0,sequence:'A'}});assert.deepEqual([edited.selection.start,edited.selection.end],[106,108]);
 const g=fixture();g.commands().selectFeature({start:1,end:2,name:'Anchor source',anchor:{domain:'reference',assembly:'hg19',contig:'chr1',start:101,end:103}});assert.deepEqual(g.calls.find(call=>call[0]==='selection')[1],{start:101,end:103,name:'Anchor source',sourceContext:{inspectionOnly:true,domain:'reference',genome:'hg19',chrom:'chr1',start:101,end:103,sourceVersion:null}});assert.equal(g.calls.some(call=>call[0]==='setRange'),false);
});
test('imported projected fragments are revalidated against current canonical source rather than trusted stale display coordinates',()=>{
 let state=loaded();const track={id:'import',source:'User import',assembly:'hg38',contig:'chr1',sourceVersion:'v1',features:[{id:'g',start:101,end:104,anchor:{assembly:'hg38',contig:'chr1',start0:101,end0:104}}]};state={...state,tracks:[track]};
 const record={...projectImportedTracks([track],state)[0].features[0],track:'import',sourceVersion:'v1'};
 assert.deepEqual(featureWorkingRange(record,{workspaceId:'A',state}),{start:1,end:4});assert.equal(featureWorkingRange({...record,sourceVersion:'old'},{workspaceId:'A',state}),null);
 const edited=applyAction(state,{id:'insert',type:'edit',payload:{start:0,end:0,sequence:'TT'}});assert.equal(featureWorkingRange(record,{workspaceId:'A',state:edited}),null);
});
test('ordinary track-only source identity cannot fall back to overlapping working numbers',()=>{
 const f=fixture(),record={id:'g',track:'atlas',start:101,end:103,name:'Track gene'};f.work.state=f.input.state={...f.state,tracks:[{id:'atlas',genome:'hg19',scope:{contig:'chr1'},features:[record]}]};
 f.commands().selectFeature(record);assert.equal(f.calls.some(call=>['setRange','setEditSequence','cursor'].includes(call[0])),false);assert.equal(f.work.state.selection.sourceContext.genome,'hg19');
 const state={...loaded(),tracks:[{id:'atlas',assembly:'hg38',contig:'chr1',features:[record]}]};assert.deepEqual(featureWorkingRange(record,{workspaceId:'A',state}),{start:1,end:3});
 const legacy={...loaded(),tracks:[{id:'atlas',features:[record]}]};assert.deepEqual(featureWorkingRange(record,{workspaceId:'A',state:legacy}),{start:1,end:3});assert.equal(featureWorkingRange({...record,genome:'hg38'},{workspaceId:'A',state:f.input.state}),null);
});
test('canonical saved reference-boundary inspection retains the exact boundary without manufacturing a base interval',()=>{
 const f=fixture(),pin={id:'reference-boundary',kind:'pin',label:'Boundary',start:102,end:102,anchor:{domain:'reference',kind:'boundary',assembly:'hg19',contig:'chr1',start:102,end:102}};
 // Synthetic compatibility fixture: current annotation creation permits only
 // reference interval highlights, but the canonical inspection resolver supports
 // exact reference boundaries. Exercise its consumer without inventing an API.
 f.work.state=f.input.state={...f.state,annotations:[pin]};f.commands().selectFeature(markAnnotationInspection(pin,'A'));
 assert.equal(f.calls.some(call=>['setRange','setEditSequence','cursor'].includes(call[0])),false);assert.deepEqual(f.work.state.selection.sourceContext,{inspectionOnly:true,domain:'reference',genome:'hg19',chrom:'chr1',start:102,end:102,sourceVersion:null});
 const edited=applyAction(f.work.state,{id:'edit',type:'edit',payload:{start:0,end:0,sequence:'TT'}});assert.deepEqual(edited.selection,f.work.state.selection);assert.equal(edited.sequence,'TTACGTACGT');
});
test('preload factory and retained selection callbacks are inert without a canonical workspace',()=>{
 const f=fixture();f.input.work=null;f.input.workRef.current=null;const commands=f.commands();assert.equal(commands.selectFeature({start:101,end:103}),false);commands.sceneSelectFeature({start:101,end:103});assert.deepEqual(f.calls,[]);
 const g=fixture(),old=g.commands();g.input.workRef.current=null;assert.equal(old.selectFeature({start:101,end:103}),false);old.sceneSelectFeature({start:101,end:103});assert.deepEqual(g.calls,[]);
});
test('canonical resolver uses unambiguous track fallback only for absent feature identity',()=>{
 const feature={track:'t',start:101,end:103},state={genome:'hg38',chrom:'chr1',tracks:[{id:'t',assembly:'hg19',scope:{contig:'chr2'}}]};
 assert.deepEqual([resolveFeatureContext(feature,state).genome,resolveFeatureContext(feature,state).chrom],['hg19','chr2']);assert.equal(resolveFeatureContext({...feature,genome:'hg38',chrom:'chr1'},state).genome,'hg38');
 assert.equal(resolveFeatureContext({...feature,genome:null},state).status,'unavailable');assert.equal(resolveFeatureContext(feature,{...state,tracks:[{id:'t',assembly:'hg19',genome:'hg38',contig:'chr2'}]}).status,'unavailable');
 assert.equal(resolveFeatureContext({...feature,anchor:{domain:'reference',assembly:'hg18',contig:'chr3',start:10,end:12}},state).genome,'hg18');assert.equal(resolveFeatureContext(null,state).status,'unavailable');
});
test('actual inspector resolver argument and App track binding preserve selected track-only source identity',async()=>{
 const f=fixture(),record={id:'g',track:'t',start:101,end:103,name:'Track only'};f.work.state=f.input.state={...f.state,tracks:[{id:'t',assembly:'hg19',contig:'chr2',features:[record]}]};f.commands().selectFeature(record);const selected=f.calls.find(call=>call[0]==='setSelected')[1];assert.equal(selected,record,'Do not rewrite original source record');
 const source=await readFile(new URL('../src/WorkspaceInspector.jsx',import.meta.url),'utf8'),app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),expression=source.match(/const featureContext=(resolveFeatureContext\([^;]+\));/)[1];
 const actual=Function('resolveFeatureContext','selected','assembly','chrom','tracks',`return ${expression};`)(resolveFeatureContext,selected,'hg38','chr1',f.work.state.tracks);assert.deepEqual([actual.genome,actual.chrom],['hg19','chr2']);assert.match(actual.ucscURL,/db=hg19/);assert.match(app,/<WorkspaceInspector[^\n]*tracks=\{state\.tracks\}/);
});
test('retained command retires on known track source-version replacement without blocking new render inspection',()=>{
 const f=fixture(),record={id:'g',track:'t',start:101,end:103};f.work.state=f.input.state={...f.state,tracks:[{id:'t',sourceVersion:'v1',features:[record]}]};const old=f.commands();f.work.state={...f.work.state,tracks:[{id:'t',sourceVersion:'v2',features:[record]}]};assert.equal(old.selectFeature(record),false);assert.deepEqual(f.calls,[]);
 f.input.state=f.work.state;f.commands().selectFeature(record);assert.ok(f.calls.some(call=>call[0]==='setSelected'));assert.ok(f.calls.some(call=>call[0]==='setRange'));
});
test('actual custom observed imported gene projection remains selectable with renderer-added identity and fragment IDs',()=>{
 const parsed=parseImport('local\tSIMULATED\tgene\t103\t108\t.\t+\t.\tID=g;Name=Imported',{format:'gff3',assembly:'custom',contigs:{local:120},minimums:{local:100}}),tracks=partitionImportedRecords(parsed,{assembly:'custom',coordinatePolicy:'declared-assembly',textHash:'SIMULATED-hash',name:'SIMULATED GFF',format:'gff3'},'dataset');
 const loadedCustom=applyAction(initialState(),{id:'custom',type:'load',payload:{genome:'custom',chrom:'local',start:100,sequence:'A'.repeat(20),tracks,source:'SIMULATED'}}),state=applyAction(loadedCustom,{id:'gap',type:'edit',payload:{start:4,end:6,sequence:'TTT'}}),gene={...customGeneOverview(state).genes[0],kind:'genes'};
 assert.ok(gene.id.includes(':fragment:'));assert.equal(gene.genome,'custom');assert.equal(gene.chrom,'local');const expected={start:gene.start-state.start,end:gene.end-state.start};assert.deepEqual(featureWorkingRange(gene,{workspaceId:'A',state}),expected);
 const f=fixture();f.work.state=f.input.state=state;f.commands().selectFeature(gene);assert.deepEqual(f.calls.find(call=>call[0]==='setRange')[1],expected);assert.equal(f.calls.find(call=>call[0]==='setEditSequence')[1],state.sequence.slice(expected.start,expected.end));assert.deepEqual([f.work.state.selection.start,f.work.state.selection.end],[gene.start,gene.end]);assert.equal(featureWorkingRange({...gene,assembly:'hg19'},{workspaceId:'A',state}),null);
});
