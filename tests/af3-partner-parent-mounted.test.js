import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useSyncExternalStore,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {api} from '../src/api.js';
import {readWorkspaceToolField} from '../src/use-workspace-field.js';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {ScientificDestinationProvider} from '../src/scientific-destination-context.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {initialState,applyAction} from '../shared/model.js';
import {transcriptContext} from '../shared/transcript-consequences.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
async function fixture(run,{replay=false,database=null,proteinContext=null,storageFault=false,legacy=false,monitorFailure=false,workingState=null,seedRaw=null,mutationsAllowed=true}={}){
 const actor=createVerifiedToolActor('partner-parent'),host=createMountedNativeHost(),key='__partnerParent'+(++serial),prior={fetch:globalThis.fetch,act:globalThis.IS_REACT_ACT_ENVIRONMENT,storage:globalThis.localStorage},requests=[],exports=[],errors=[],focuses=[],monitorActions=[],storage=new Map();
 const work={id:'SIMULATED-partner-parent-'+serial,state:workingState||{name:'SIMULATED local input',sequence:'ACGT',genome:'custom',chrom:'SIMULATED',start:0,source:'SIMULATED',sequenceRevision:{id:'SIMULATED-r1'}},structureEvidence:[],structureCorrespondences:[]},before=structuredClone(work),scope=replay?'alphafold:replay:SIMULATED-past':'alphafold';let root,Panel,request=null,onAdmitted=null;const destinationOwner={};function Admission({children,request}){useLayoutEffect(()=>{const callback=onAdmitted;onAdmitted=null;callback?.();},[request]);return children;}
 if(legacy)storage.set('biolens:tool-draft:v1:'+JSON.stringify([work.id,'alphafold','partners']),JSON.stringify({version:1,value:'SIMULATED unassigned original'}));
 if(seedRaw!==null)storage.set('biolens:tool-draft:v2:'+JSON.stringify(['partner-parent',work.id,scope,'seed']),seedRaw);
 globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>{if(storageFault)throw Error('SIMULATED storage unavailable');storage.set(key,value);},removeItem:key=>storage.delete(key)};
 const service=createWorkspaceJobService({schedule:()=>({}),unschedule(){},request:async path=>{requests.push({method:'GET',path,monitor:true});if(monitorFailure)throw Error('SIMULATED monitoring unavailable');return path.endsWith('/computation-policies')?{runs:[],policies:[]}:[];}});
 const originalStop=service.stop.bind(service),originalResume=service.resumeWorkspace.bind(service);service.stop=id=>{monitorActions.push('stop');return originalStop(id);};service.resumeWorkspace=id=>{monitorActions.push('resume');return originalResume(id);};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.fetch=async(url,options)=>{
  requests.push({method:options.method,path:String(url)});assert.equal(options.method,'GET','No scientific mutation during local partner preparation');
  if(String(url).startsWith('/api/alphafold/database/')&&database)return {ok:true,json:async()=>database.promise};
  if(url==='/api/alphafold/config')return {ok:true,json:async()=>({configured:false,submissionReady:false,reason:'SIMULATED offline',providerIdentity:null,providerContractHash:null})};
  if(url===`/api/workspaces/${work.id}/structure-evidence`)return {ok:true,json:async()=>[]};
  throw Error('Undeclared partner parent fixture read '+url);
 };
 function Native({tag,...props}){useLayoutEffect(()=>{const ref=props.ref;if(!ref)return;const node=host.nodes.find(node=>node.props.ref===ref);assert.ok(node,'actual mounted child native ref prerequisite');node.isConnected=true;node.disabled=props.disabled;node.focus=()=>focuses.push(node.props.id||node.props['data-scientific-destination']);const cleanup=typeof ref==='function'?ref(node):(ref.current=node,undefined);return()=>{node.isConnected=false;if(typeof cleanup==='function')cleanup();else if(typeof ref==='function')ref(null);else ref.current=null;};});return host.create(tag,props);}
 const native=(type,props,...children)=>typeof type==='string'?React.createElement(Native,{...props,tag:type},...children):React.createElement(type,props,...children);
 const env={native,api,download:(...args)=>exports.push(args),workspaceJobs:service,useWorkspaceJobs:id=>useSyncExternalStore(fn=>service.subscribe(id,fn),()=>service.snapshot(id))};globalThis[key]=env;
 async function compile(url){let source=await readFile(url,'utf8'),changes=[];for(const node of parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(node=>node.type==='ImportDeclaration')){
  const path=node.source.value;let replacement;
  if(path==='lucide-react')replacement=node.specifiers.map(specifier=>`const ${specifier.local.name}=()=>null;`).join('');
  else if(path==='./api.js')replacement=`const {api,download}=globalThis[${JSON.stringify(key)}];`;
  else if(path==='./use-workspace-jobs.js')replacement=`const {workspaceJobs,useWorkspaceJobs}=globalThis[${JSON.stringify(key)}];`;
  else if(path.endsWith('.jsx')&&!['./AF3PartnerFields.jsx','./JobMonitoringControls.jsx','./ToolDraftStatus.jsx','./LegacyToolDraftRecovery.jsx'].includes(path))replacement=node.specifiers.map(specifier=>`const ${specifier.local.name}=()=>null;`).join('');
  if(replacement!==undefined){changes.push({start:node.start,end:node.end,value:replacement});continue;}
  const target=path.startsWith('.')?new URL(path,url):null,href=target?(path.endsWith('.jsx')?await compile(target):target.href):pathToFileURL(require.resolve(path)).href;changes.push({start:node.source.start,end:node.source.end,value:JSON.stringify(href)});
 }for(const change of changes.sort((a,b)=>b.start-a.start))source=source.slice(0,change.start)+change.value+source.slice(change.end);source+=`\nconst native=globalThis[${JSON.stringify(key)}].native;`;const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native'});return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');}
 try{Panel=(await import(await compile(new URL('../src/AlphaFoldPanel.jsx',import.meta.url)))).default;const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});const render=async()=>act(async()=>root.render(React.createElement(Admission,{request},React.createElement(ScientificDestinationProvider,{request,open:true,panel:'alphafold',owner:destinationOwner},React.createElement(Panel,{work,proteinContext,readOnly:replay,mutationsAllowed,replaySnapshot:replay?{key:'SIMULATED-past',revision:0,at:1}:null,onError:error=>errors.push(error),onCreate(){throw Error('No DNA create authorized');}})))));await render();
  const field=(index,name)=>host.nodes.find(node=>node.props['data-partner-index']===index&&node.props['data-partner-field']===name),raw=()=>host.nodes.find(node=>node.props.id==='af-partners'),button=name=>host.nodes.find(node=>node.tag==='button'&&node.props.children===name);
  await run({monitorActions,storage,text:()=>host.snapshot().children.flatMap(node=>node.children).join("\n"),focuses,nodes:()=>host.nodes,arrive:async(id,isCurrent=()=>true,afterAdmission=null)=>{onAdmitted=afterAdmission;request={id,token:{},isCurrent};await render();},rerender:render,field,raw,button,requests,exports,errors,work,before,checkboxes:()=>host.nodes.filter(node=>node.tag==='input'&&node.props.type==='checkbox').map(node=>node.props.checked),canonical:()=>readWorkspaceToolField(work.id,scope,'partners','[]'),act,changeRaw:async value=>act(async()=>raw().props.onChange({target:{value}})),change:async(index,name,value)=>act(async()=>field(index,name).props.onChange({target:{value}})),unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());service.dispose();actor.retire();delete globalThis[key];if(prior.storage===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior.storage;if(prior.fetch===undefined)delete globalThis.fetch;else globalThis.fetch=prior.fetch;if(prior.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior.act;}
}
test('actual Panel+real partner leaf share canonical advanced draft with no extra reads, consent or submit',()=>fixture(async f=>{
 assert.ok(f.raw(),'actual existing advanced JSON textarea');const baseline=structuredClone(f.requests),consent=f.checkboxes(),raw='[{"type":"rna","sequence":"ACGU","unknown":9007199254740993}]';assert.ok(consent.length>0,'actual parent consent controls rendered');await f.changeRaw(raw);assert.ok(f.field(0,'sequence'),'actual new partner controls mounted');const node=f.field(0,'sequence');await f.change(0,'sequence','>partner\nac gu');assert.ok(f.field(0,'sequence')===node);assert.equal(f.raw().props.value,f.canonical());assert.ok(f.canonical().includes('9007199254740993'));assert.deepEqual(f.requests,baseline);assert.deepEqual(f.checkboxes(),consent);await f.act(async()=>f.button('New prediction').props.onClick());await f.act(async()=>f.button('Export AlphaFold3 JSON').props.onClick());assert.equal(f.exports.length,1);assert.deepEqual(JSON.parse(f.exports[0][1]).sequences,[{dna:{id:'A',sequence:'ACGT'}},{rna:{id:'B',sequence:'ACGU'}}]);assert.deepEqual(f.requests,baseline);assert.deepEqual(f.checkboxes(),consent);assert.deepEqual(f.errors,[]);assert.deepEqual(f.work,f.before);
}));
test('actual replay panel preserves same editable local partner preparation and offline export only',()=>fixture(async f=>{
 assert.deepEqual(f.requests,[]);await f.changeRaw('[{"type":"protein","sequence":"MPEPTIDE"}]');assert.equal(f.field(0,'sequence').props.disabled,false);await f.change(0,'id','ZZ');await f.act(async()=>f.button('New prediction').props.onClick());await f.act(async()=>f.button('Export AlphaFold3 JSON').props.onClick());assert.deepEqual(JSON.parse(f.exports[0][1]).sequences[1],{protein:{id:'ZZ',sequence:'MPEPTIDE'}});assert.deepEqual(f.requests,[]);assert.deepEqual(f.work,f.before);
},{replay:true}));
test('real parent F13 guard and leaf cleanup reject old Advanced JSON and row callbacks after unmount',()=>fixture(async f=>{
 await f.changeRaw('[{"type":"dna","sequence":"ACGT"}]');const oldRaw=f.raw().props.onChange,oldField=f.field(0,'sequence').props.onChange,before=f.canonical(),reads=structuredClone(f.requests);await f.unmount();oldRaw({target:{value:'[]'}});oldField({target:{value:'TGCA'}});assert.equal(f.canonical(),before);assert.deepEqual(f.requests,reads);assert.deepEqual(f.exports,[]);
}));

test('actual protein panel offers explicit task choices without replacing mounted preparation or reading data',()=>fixture(async f=>{
 const reads=structuredClone(f.requests),raw=f.raw();
 assert.ok(raw,'actual preparation controller and existing canonical partners field mounted');
 assert.ok(f.button('Existing structure'),'explicit task choice missing');
 assert.ok(f.button('Find similar proteins'),'existing scientific action remains independently available');
 assert.ok(f.button('Similarity search'),'explicit similarity task choice missing');
 assert.ok(f.button('New prediction'),'explicit preparation task choice missing');
 await f.act(async()=>f.button('New prediction').props.onClick());
 assert.ok(f.raw()===raw,'task arrival preserves actual mounted field identity');
 assert.deepEqual(f.requests,reads,'task choice performs no lookup, metadata refresh or submission');
 assert.deepEqual(f.work,f.before);
}));

test('real destination provider reveals the exact task without replacing drafts or issuing requests',()=>fixture(async f=>{
 const reads=structuredClone(f.requests),raw=f.raw();await f.changeRaw('[{"type":"rna","sequence":"ACGU"}]');
 await f.arrive('protein.predict');assert.equal(f.button('New prediction').props['aria-pressed'],true);
 assert.deepEqual(f.focuses,['af-sequence'],'actual published native field ref receives the current command focus');
 assert.ok(f.raw()===raw);assert.equal(f.raw().props.value,'[{"type":"rna","sequence":"ACGU"}]');
 await f.arrive('protein.similarity');assert.equal(f.button('Similarity search').props['aria-pressed'],true);
 assert.deepEqual(f.focuses,['af-sequence','af-protein']);
 await f.arrive('protein.existing',()=>false);assert.equal(f.button('Similarity search').props['aria-pressed'],true,'retired command cannot reveal a task');
 await f.act(async()=>f.button('Existing structure').props.onClick());await f.rerender();
 assert.equal(f.button('Existing structure').props['aria-pressed'],true,'explicit click-only choice survives pending-request rerender');
 assert.deepEqual(f.focuses,['af-sequence','af-protein'],'retired command and manual task selection do not steal focus');
 assert.ok(f.raw()===raw);assert.deepEqual(f.requests,reads);assert.deepEqual(f.work,f.before);
}));

test('task switch rejects a hidden initial action while an issued lookup retains its acknowledgement',async()=>{
 let resolve;const database={promise:new Promise(done=>{resolve=done;})};
 await fixture(async f=>{
  const accession=f.nodes().find(node=>node.props.id==='af-accession');
  await f.act(async()=>accession.props.onChange({target:{value:'SIMULATED-P1'}}));
  const lookup=f.button('Look up AlphaFold database').props.onClick;let pending;
  await f.act(async()=>{pending=lookup();});
  assert.equal(f.requests.filter(row=>row.path.includes('/database/')).length,1);
  await f.act(async()=>f.button('New prediction').props.onClick());
  await f.act(async()=>lookup());
  assert.equal(f.requests.filter(row=>row.path.includes('/database/')).length,1,'hidden old action cannot dispatch another read');
  await f.act(async()=>{resolve([{entryId:'SIMULATED-result',uniprotDescription:'SIMULATED retained lookup',uniprotSequence:'MPEPTIDE'}]);await pending;});
  assert.ok(f.nodes().some(node=>node.tag==='h4'&&node.props.children==='SIMULATED retained lookup'),'issued result survives task switch');
  assert.equal(f.button('New prediction').props['aria-pressed'],true,'acknowledgement does not switch the chosen task');
  assert.deepEqual(f.work,f.before);
 },{database});
});

test('actual result-to-similarity handoff reveals and focuses the same retained protein field without submitting',()=>fixture(async f=>{
 const input=f.nodes().find(node=>node.props.id==='af-accession');
 await f.act(async()=>input.props.onChange({target:{value:'SIMULATED-P1'}}));
 await f.act(async()=>f.button('Look up AlphaFold database').props.onClick());
 const protein=f.nodes().find(node=>node.props.id==='af-protein'),reads=structuredClone(f.requests);
 assert.ok(f.button('Use protein for similarity search'),'actual completed record exposes the handoff');
 await f.act(async()=>f.button('Use protein for similarity search').props.onClick());
 assert.equal(f.button('Similarity search').props['aria-pressed'],true,'explicit handoff reveals its destination');
 assert.ok(f.nodes().find(node=>node.props.id==='af-protein')===protein);
 assert.equal(protein.props.value,'MPEPTIDE');assert.deepEqual(f.focuses,['af-protein']);
 assert.deepEqual(f.requests,reads);assert.deepEqual(f.work,f.before);
 const oldHandoff=f.button('Use protein for similarity search').props.onClick;
 await f.act(async()=>f.button('Existing structure').props.onClick());
 await f.act(async()=>input.props.onChange({target:{value:'SIMULATED-replacement'}}));
 await f.act(async()=>oldHandoff());
 assert.equal(f.button('Existing structure').props['aria-pressed'],true,'retired record callback cannot reveal its old result');
 assert.deepEqual(f.focuses,['af-protein']);assert.deepEqual(f.requests,reads);
},{database:{promise:Promise.resolve([{entryId:'SIMULATED-result',uniprotSequence:'MPEPTIDE'}])}}));

test('click-only task choice after real provider admission cancels pending reveal before field readiness',()=>fixture(async f=>{
 await f.arrive('protein.predict',()=>true,()=>f.button('Existing structure').props.onClick());
 assert.equal(f.button('Existing structure').props['aria-pressed'],true);
 assert.deepEqual(f.focuses,[],'cancelled hidden command cannot focus after admission');
 await f.rerender();assert.equal(f.button('Existing structure').props['aria-pressed'],true);
 assert.deepEqual(f.focuses,[]);
}));

test('actual task shows local preparation source without inventing linked provenance for a typed accession',()=>fixture(async f=>{
 const accession=f.nodes().find(node=>node.props.id==='af-accession'),reads=structuredClone(f.requests);
 await f.act(async()=>accession.props.onChange({target:{value:'SIMULATED-user-accession'}}));
 assert.equal(accession.props.value,'SIMULATED-user-accession');assert.deepEqual(f.requests,reads);assert.deepEqual(f.work,f.before);
 const chip=f.nodes().find(node=>node.props['data-protein-task-source']==='existing');
 assert.ok(chip,'actual selected task lacks its required scope/source summary');
 assert.equal(typeof chip.props.children,'string');assert.match(chip.props.children,/user.entered accession/i);
}));

const monitorSummary=f=>f.nodes().find(node=>node.tag==='summary'&&Array.isArray(node.props.children)&&String(node.props.children[0]).startsWith('Workspace job monitoring'));
const summaryText=node=>node.props.children.flat(Infinity).filter(value=>typeof value==='string').join('');

test('real monitor remains mounted behind routine disclosure, with no implicit Stop or Resume on task changes',()=>fixture(async f=>{
 const details=f.nodes().find(node=>node.props.className==='job-monitoring-compact'),summary=monitorSummary(f),stop=f.button('Stop monitoring'),reads=structuredClone(f.requests);
 assert.ok(details);assert.ok(summary);assert.ok(stop);assert.deepEqual(f.monitorActions,[]);
 const nodes=f.nodes();assert.ok(nodes.indexOf(nodes.find(node=>node.tag==='h2'))<nodes.indexOf(summary));
 details.open=true;await f.act(async()=>details.props.onToggle({currentTarget:details}));await f.rerender();assert.equal(details.open,true,'healthy rerender preserves explicit native expansion');
 details.open=false;await f.act(async()=>details.props.onToggle({currentTarget:details}));await f.rerender();await f.act(async()=>f.button('New prediction').props.onClick());
 assert.ok(f.nodes().find(node=>node.props.className==='job-monitoring-compact')===details,'same real monitor subtree retained');
 assert.ok(f.button('Stop monitoring')===stop);assert.deepEqual(f.requests,reads);assert.deepEqual(f.monitorActions,[]);
 await f.act(async()=>stop.props.onClick());assert.deepEqual(f.monitorActions,['stop']);assert.match(summaryText(monitorSummary(f)),/Paused by you; jobs continue/);
 assert.equal(details.open,true,'critical pause leaves actual Stop/Resume controls uncollapsed');details.open=false;await f.act(async()=>details.props.onToggle({currentTarget:details}));assert.equal(details.open,true,'critical recovery controls cannot be collapsed');
 assert.equal(f.button('Stop monitoring').props.disabled,true);
 await f.act(async()=>f.button('Resume monitoring').props.onClick());assert.deepEqual(f.monitorActions,['stop','resume']);assert.match(summaryText(monitorSummary(f)),/current/);
}));

test('real monitoring error stays in the closed-disclosure summary without invented success or implicit Resume',()=>fixture(async f=>{
 const summary=monitorSummary(f);assert.ok(summary);assert.match(summaryText(summary),/retrying.*SIMULATED monitoring unavailable/);
 assert.equal(f.nodes().find(node=>node.props.className==='job-monitoring-compact').open,true,'error expands actual monitoring controls');assert.ok(f.button('Resume monitoring'));
 assert.deepEqual(f.monitorActions,[]);assert.ok(f.button('Resume status refresh'),'original explicit recovery action retained');
},{monitorFailure:true}));

test('actual memory-only draft warning remains uncollapsed with original failure and no healthy saved disclosure',()=>fixture(async f=>{
 const warning=f.nodes().find(node=>node.props['data-tool-draft-state']==='memory-only');assert.ok(warning);assert.match(warning.props.children,/memory only.*SIMULATED storage unavailable/);
 assert.equal(f.nodes().filter(node=>node.props.className==='tool-draft-compact').length,0);assert.deepEqual(f.monitorActions,[]);
},{storageFault:true}));

test('actual quarantined draft recovery remains mounted, visible and locally inspectable across task changes',()=>fixture(async f=>{
 const review=f.button('Review unassigned local drafts');assert.ok(review);assert.ok(f.nodes().some(node=>node.props['data-tool-draft-state']==='legacy-quarantined'));
 assert.equal(f.nodes().filter(node=>node.props.className==='tool-draft-compact').length,0);
 const reads=structuredClone(f.requests);await f.act(async()=>f.button('New prediction').props.onClick());assert.ok(f.button('Review unassigned local drafts')===review);
 await f.act(async()=>review.props.onClick());assert.match(f.text(),/1 detected unassigned fields/);assert.ok(f.nodes().some(node=>node.tag==='button'&&Array.isArray(node.props.children)&&node.props.children[0]==='Export original unassigned draft '&&node.props.children[1]===1));assert.deepEqual(f.requests,reads);assert.equal(f.exports.length,0);
},{legacy:true}));

test('actual producer-linked metadata labels retire when equal-text native edits explicitly take manual ownership',()=>{
 const sequence='ATGCCTGAACCTACTATTGATGAATAA',state=applyAction(initialState(),{id:'source-label-seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:0,sequence,source:'SIMULATED',tracks:[]}});
 const proteinContext=transcriptContext(state,{id:'SIMULATED-transcript',genome:'custom',chrom:'SIMULATED',strand:'+',exons:[{start:0,end:sequence.length}],cdsStart:0,cdsEnd:sequence.length,geneticCode:1,verifiedAccession:true,accession:'P12345',accessionProvenance:{source:'SIMULATED accession metadata',version:'v1'},transcriptSource:{track:'SIMULATED-transcript-track',source:'SIMULATED actual transcript source',sourceVersion:'SIMULATED-tv1'}});
 assert.equal(proteinContext.status,'ready');assert.equal(proteinContext.protein,'MPEPTIDE*');assert.equal(Object.hasOwn(proteinContext.origin,'source'),false);assert.equal(Object.hasOwn(proteinContext.origin,'sourceVersion'),false);
 return fixture(async f=>{
 const existing=()=>f.nodes().find(node=>node.props['data-protein-task-source']==='existing'),prediction=()=>f.nodes().find(node=>node.props['data-protein-task-source']==='predict');
 assert.match(existing().props.children,/Source-declared linked accession P12345.*SIMULATED accession metadata/);
 assert.match(prediction().props.children,/Linked annotated translation.*custom \/ SIMULATED/);
 assert.match(prediction().props.children,/source: SIMULATED actual transcript source; version: SIMULATED-tv1/);
 const accession=f.nodes().find(node=>node.props.id==='af-accession'),sequence=f.nodes().find(node=>node.props.id==='af-sequence'),reads=structuredClone(f.requests);
 await f.act(async()=>accession.props.onChange({target:{value:'P12345'}}));assert.match(existing().props.children,/User-entered/);
 await f.act(async()=>sequence.props.onChange({target:{value:sequence.props.value}}));assert.match(prediction().props.children,/User-supplied protein/);assert.deepEqual(f.requests,reads);
 },{proteinContext,workingState:state});
});

test('actual replay summaries remain local preparation without borrowing working source as recorded job provenance',()=>fixture(async f=>{
 const chips=f.nodes().filter(node=>node.props['data-protein-task-source']);assert.equal(chips.length,3);
 for(const chip of chips){assert.match(chip.props.children,/Replay-local.*not recorded job input/);assert.doesNotMatch(chip.props.children,/Linked working DNA/);}
 assert.equal(f.nodes().filter(node=>node.props.className==='job-monitoring-compact').length,0);assert.deepEqual(f.requests,[]);
},{replay:true}));

test('actual seed receiver restores legacy numeric text literally and requires an owned whole-number commit before export',()=>{
 const original='{ "version":2,"value":"007","updatedAt":1,"future":9007199254740993,"duplicate":1,"duplicate":2 }';
 return fixture(async f=>{
  const seed=()=>f.nodes().find(node=>node.props.id==='af-seed'),key='biolens:tool-draft:v2:'+JSON.stringify(['partner-parent',f.work.id,'alphafold','seed']),enter=async()=>f.act(async()=>{const target={};seed().props.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault(){}});});
  assert.equal(seed().props.value,'007');assert.equal(f.storage.get(key),original);await f.act(async()=>f.button('New prediction').props.onClick());const oldExport=f.button('Export AlphaFold3 JSON').props.onClick,requests=structuredClone(f.requests);
  await f.act(async()=>{seed().props.onChange({target:{value:''}});oldExport();});assert.equal(f.exports.length,0);assert.equal(seed().props.value,'');assert.equal(seed().props['aria-invalid'],true);await enter();assert.equal(f.storage.get(key),original);
  await f.act(async()=>seed().props.onChange({target:{value:'1.5'}}));await enter();assert.equal(f.storage.get(key),original);assert.equal(f.exports.length,0);
  await f.act(async()=>seed().props.onChange({target:{value:'9'}}));assert.equal(f.button('Export AlphaFold3 JSON').props.disabled,true);await enter();assert.equal(seed().props.value,'9');assert.equal(workspaceFieldStore.inspectDeclaredField(f.work.id,'alphafold','seed').intent,'user-edit');const wrapper=f.storage.get(key);assert.ok(wrapper.includes('"future":9007199254740993,"duplicate":1,"duplicate":2'));assert.equal(JSON.parse(wrapper).value,9);
  await f.act(async()=>f.button('Export AlphaFold3 JSON').props.onClick());assert.deepEqual(JSON.parse(f.exports[0][1]).modelSeeds,[9]);assert.deepEqual(f.requests,requests);assert.deepEqual(f.work,f.before);assert.deepEqual(f.errors,[]);
 },{seedRaw:original});
});
test('actual historical seed callbacks cannot edit original committed data while offline committed export remains available',()=>fixture(async f=>{
 const seed=()=>f.nodes().find(node=>node.props.id==='af-seed'),before=seed().props.value,stored=[...f.storage];assert.equal(seed().props.readOnly,true);const change=seed().props.onChange,enter=seed().props.onKeyDown;
 await f.act(async()=>{change({target:{value:'9'}});const target={};enter({key:'Enter',target,currentTarget:target,preventDefault(){}});});assert.equal(seed().props.value,before);assert.deepEqual([...f.storage],stored);await f.act(async()=>f.button('New prediction').props.onClick());await f.act(async()=>f.button('Export AlphaFold3 JSON').props.onClick());assert.deepEqual(JSON.parse(f.exports[0][1]).modelSeeds,[Number(before)]);assert.deepEqual(f.requests,[]);assert.deepEqual(f.work,f.before);
},{replay:true}));
test('actual mutation-blocked seed rejects direct callbacks and still exports valid committed legacy007',()=>fixture(async f=>{
 const seed=()=>f.nodes().find(node=>node.props.id==='af-seed'),stored=[...f.storage],requests=structuredClone(f.requests);assert.equal(seed().props.value,'007');assert.equal(seed().props.readOnly,true);await f.act(async()=>{seed().props.onChange({target:{value:'9'}});const target={};seed().props.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault(){}});});assert.equal(seed().props.value,'007');assert.deepEqual([...f.storage],stored);await f.act(async()=>f.button('New prediction').props.onClick());await f.act(async()=>f.button('Export AlphaFold3 JSON').props.onClick());assert.deepEqual(JSON.parse(f.exports[0][1]).modelSeeds,[7]);assert.deepEqual(f.requests,requests);assert.deepEqual(f.work,f.before);
},{mutationsAllowed:false,seedRaw:'{"version":2,"value":"007","updatedAt":1}'}));
