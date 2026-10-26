import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedJsxTreeCapture} from './helpers/mounted-jsx-tree-capture.js';
const require=createRequire(import.meta.url);
const capture=createMountedJsxTreeCapture();
async function load(name,replacements){
 let source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');
 source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`);
 for(const [before,after] of replacements)source=source.replace(before,after);
 if(name==='WorkspaceCollectionSidebar')source=source.replace("from './settings-destination-context.js'",`from ${JSON.stringify(new URL('../src/settings-destination-context.js',import.meta.url).href)}`)+'\nconst native=(...args)=>globalThis.__sidebarBoundaryCapture.create(...args);';
 source=source.replace(/from\s+(['"])(\.[^'"]+)\1/g,(_all,_quote,path)=>`from ${JSON.stringify(new URL(path,new URL(`../src/${name}.jsx`,import.meta.url)).href)}`);
 if(name==='WorkspaceHeaderNotices')source+='\nconst native=(...args)=>globalThis.__sidebarBoundaryCapture.create(...args);';
 const {code}=await transform(source,{loader:'jsx',format:'esm',...(['WorkspaceCollectionSidebar','WorkspaceHeaderNotices'].includes(name)?{jsxFactory:'native'}:{})});
 return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}
const Sidebar=await load('WorkspaceCollectionSidebar',[
 ["import {Layers,X,Plus,FilePlus,Download,ArrowUpRight} from 'lucide-react';",'const Layers="i-layers",X="i-x",Plus="i-plus",FilePlus="i-new",Download="i-download",ArrowUpRight="i-arrow";'],
 ["import WindowResize from './PersistedWindowResize.jsx';",'const WindowResize="test-resize";'],
 ["import ReferenceSequencePicker from './ReferenceSequencePicker.jsx';",'const ReferenceSequencePicker="test-reference";'],
 ["import EvidenceStatus from './EvidenceStatus.jsx';",'const EvidenceStatus="test-evidence";'],
 ["import {ActionStatusText} from './ActionStatus.js';",'const ActionStatusText="test-status";'],
 ["import {TRACK_COLORS} from './SequenceTracks.jsx';",'const TRACK_COLORS={gene:"#123456",custom:"#abcdef"};'],
]);
const Header=await load('WorkspaceHeaderNotices',[["import {ChevronRight,Settings2,X,Check} from 'lucide-react';",'const ChevronRight="i-right",Settings2="i-settings",X="i-x",Check="i-check";']]);
async function sidebarTree(props){const prior=globalThis.__sidebarBoundaryCapture;globalThis.__sidebarBoundaryCapture=capture;try{return await capture.render(Sidebar,props);}finally{if(prior===undefined)delete globalThis.__sidebarBoundaryCapture;else globalThis.__sidebarBoundaryCapture=prior;}}
async function headerTree(props){const prior=globalThis.__sidebarBoundaryCapture;globalThis.__sidebarBoundaryCapture=capture;try{return await capture.render(Header,props);}finally{if(prior===undefined)delete globalThis.__sidebarBoundaryCapture;else globalThis.__sidebarBoundaryCapture=prior;}}
function all(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(all)];}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}
function sidebarProps(){return {open:true,layout:'immersive',workspaceId:'w',workspaceName:'Current',workspaces:[],online:false,actionStatus:{},statusIdentity:{workspaceId:'w',userId:'u'},viewDirty:{current:true},syncPaused:true,assembly:'hg38',organisms:[{id:'hg38',name:'Human',scientific:'Homo sapiens',assembly:'hg38'}],referenceSequences:[{name:'chr11',size:100}],referenceDisabled:false,overlays:{genes:true,unknown:false},tracks:[{id:'genes',label:'Genes',kind:'gene'}],evidenceKey:'w:live',evidenceReadOnly:false,evidenceTracks:[{id:'genes'}]};}

test('production full sidebar preserves host DOM, canonical status and scope-dependent child keys',async()=>{
 const props=sidebarProps(),tree=await sidebarTree(props),nodes=all(tree);
 assert.equal(tree.type,'aside');assert.equal(tree.props.className,'sidebar open');
 const resize=nodes.find(n=>n.type==='test-resize');assert.deepEqual(resize.props,{label:'scene collection',resetKey:'immersive'});
 const status=nodes.find(n=>n.type==='test-status');
 assert.equal(status.props.store,props.actionStatus);assert.equal(status.props.identity,props.statusIdentity);assert.equal(status.props.viewDirtyRef,props.viewDirty);assert.equal(status.props.syncPaused,true);assert.equal(status.props.online,false);
 const reference=nodes.find(n=>n.type==='test-reference');assert.equal(reference.key,'hg38');assert.equal(reference.props.sequences,props.referenceSequences);assert.equal(reference.props.disabled,false);
 const evidence=nodes.find(n=>n.type==='test-evidence');assert.equal(evidence.key,'w:live');assert.equal(evidence.props.tracks,props.evidenceTracks);assert.equal(evidence.props.readOnly,false);
 const workspace=nodes.find(n=>n.props?.['aria-label']==='Select workspace');assert.equal(workspace.props.value,'w');assert.equal(text(workspace),'Current');
 assert.ok(text(tree).includes('Homo sapiens'));assert.ok(text(tree).includes('Reference data provider: UCSC Genome Browser'));
 const closed=await sidebarTree({...props,open:false});assert.equal(closed.props.className,'sidebar ');assert.ok(all(closed).some(n=>n.type==='test-reference'),'closed sidebar remains mounted');
});

test('production sidebar passes scope/refetch/evidence callbacks and overlay intent without swallowing scale errors',async()=>{
 const props=sidebarProps(),calls=[],change=e=>calls.push(['workspace',e.target.value]),refresh=()=>{},open=()=>{},retry=()=>{},cancel=()=>{},scale=()=>Promise.reject(new Error('scale rejected')),shared=()=>{},close=()=>{},create=()=>{},exportWork=()=>{};
 Object.assign(props,{onWorkspaceChange:change,onRefreshList:refresh,onReferenceOpen:open,onEvidenceRetry:retry,onEvidenceCancel:cancel,onScale:scale,onSharedScale:shared,onClose:close,onNew:create,onExport:exportWork,onOrganismChange:value=>calls.push(['assembly',value]),onToggleOverlay:(key,enabled)=>calls.push(['overlay',key,enabled])});
 const nodes=all(await sidebarTree(props)),workspace=nodes.find(n=>n.props?.['aria-label']==='Select workspace');
 assert.equal(workspace.props.onFocus,refresh);assert.equal(workspace.props.onChange,change);workspace.props.onChange({target:{value:'other'}});
 nodes.find(n=>n.props?.['aria-label']==='Select reference assembly').props.onChange({target:{value:'hg19'}});
 const toggles=nodes.filter(n=>n.props?.className==='layer-toggle');assert.deepEqual(toggles.map(n=>n.key),['genes','unknown']);toggles[0].props.onClick();
 assert.deepEqual(calls,[['workspace','other'],['assembly','hg19'],['overlay','genes',true]]);
 assert.equal(nodes.find(n=>n.type==='test-reference').props.onOpen,open);
 const evidence=nodes.find(n=>n.type==='test-evidence');assert.equal(evidence.props.onRetry,retry);assert.equal(evidence.props.onCancel,cancel);assert.equal(evidence.props.onSharedScale,shared);assert.equal(evidence.props.onScale,scale);await assert.rejects(evidence.props.onScale(),/scale rejected/);
 assert.equal(nodes.find(n=>n.props?.['aria-label']==='Close workspace controls').props.onClick,close);
 assert.equal(nodes.find(n=>n.type==='button'&&text(n).includes('Create DNA')).props.onClick,create);assert.equal(nodes.find(n=>n.type==='button'&&text(n).includes('Export workspace')).props.onClick,exportWork);
 const custom=all(await sidebarTree({...props,assembly:'custom',referenceDisabled:true,evidenceReadOnly:true,onScale:undefined,onSharedScale:undefined}));
 assert.equal(custom.find(n=>n.type==='test-reference').key,'custom');assert.equal(custom.find(n=>n.type==='test-reference').props.disabled,true);assert.equal(custom.find(n=>n.type==='test-evidence').props.readOnly,true);assert.equal(custom.find(n=>n.type==='test-evidence').props.onScale,undefined);
});

test('production header/notices preserves sibling hosts, interval display and dismiss/rename handlers',async()=>{
 const rename=()=>{},error=()=>{},notice=()=>{},resume=()=>{},prior={sequenceRevision:'r'},tree=await headerTree({organisms:[],assembly:'custom',chrom:'draft',workspaceName:'Project',onRename:rename,replaying:true,center:50,span:100,source:'SIMULATED',openSpan:'100 bp',revision:7,error:'Failed',notice:'Retained',unresolvedResume:{reason:'deleted target',priorContext:prior},onDismissError:error,onDismissNotice:notice,onDismissResume:resume}),nodes=all(tree);
 assert.equal(tree.type,Symbol.for('react.fragment'));assert.equal(tree.props.children.length,4);assert.equal(tree.props.children[0].props.className,'workspace-top viewport-title');
 assert.ok(text(tree).includes('Custom DNA'));assert.ok(text(tree).includes('REPLAY'));assert.ok(text(tree).includes('revision 7'));assert.match(text(tree),/draft:1–100/);
 assert.equal(nodes.find(n=>n.props?.title==='Rename workspace').props.onClick,rename);
 for(const [label,fn] of [['Dismiss error',error],['Dismiss notice',notice],['Dismiss unresolved previous target',resume]])assert.equal(nodes.find(n=>n.props?.['aria-label']===label).props.onClick,fn);
 assert.equal(text(nodes.find(n=>n.type==='pre')),JSON.stringify(prior,null,2));
 const quiet=await headerTree({organisms:[],assembly:'custom',chrom:'draft',workspaceName:'P',center:0,span:10,revision:1});assert.equal(all(quiet).filter(n=>n.props?.role).length,0);assert.ok(text(quiet).includes('LIVE WORKSPACE'));
});

test('App keeps workspace-switch order, reference navigation and source-scoped evidence guards',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(app,/onWorkspaceChange=\{changeWorkspace\}/);
 const change=app.slice(app.indexOf('  async function changeWorkspace('),app.indexOf('  async function share('));
 // A failed destination read retains the old inspection. Reset only inside the
 // owned successful read callback; the canonical reader supplies await guards.
 const read=change.indexOf('await readSavedWorkspace('),apply=change.indexOf('apply:'),reset=change.indexOf('setHistoryIndex(null)');
 assert.ok(read>=0&&read<apply&&apply<reset&&reset<change.indexOf('accept(next)'));
 assert.ok(change.indexOf('++loadGeneration.current')<read);
 const reader=await readFile(new URL('../src/use-workspace-saved-read.js',import.meta.url),'utf8');
 assert.match(reader,/statusIdentity\.current\?\.userId===options\.userId/);
 assert.match(reader,/workRef\.current\?\.id===options\.ownerWorkspaceId/);
 assert.match(reader,/loadGeneration\.current===options\.generation/);
 assert.ok(reader.indexOf("if(!current())return {status:'obsolete'}")<reader.indexOf('if(options.apply)options.apply('));
 assert.match(app,/referenceSequences=\{chromosomeAssembly===state\.genome\?chromosomes:\[\]\} referenceDisabled=\{referencePicker\.disabled\}/);
 assert.match(app,/const referencePicker=referencePickerAvailability\(\{assembly:state\.genome,catalogAssembly:chromosomeAssembly,sequences:chromosomes,status:currentChromosomeMetadataStatus,historyIndex\}\)/);
 assert.match(app,/referenceUnavailableReason=\{referencePicker\.reason\} onReferenceRetry=\{referencePicker\.canRetry\?retryChromosomeMetadata:undefined\}/);
 // Preserve the original history/custom disabling contract through the shared
 // availability producer, including when a populated matching catalogue exists.
 const {referencePickerAvailability}=await import('../shared/reference-picker-availability.js');
 const catalog={assembly:'hg38',catalogAssembly:'hg38',sequences:[{name:'chr1',size:100}],status:{assembly:'hg38',status:'ready'},historyIndex:null};
 assert.equal(referencePickerAvailability(catalog).disabled,false);
 for(const patch of [{historyIndex:0},{assembly:'custom',catalogAssembly:'custom'}]){
  const availability=referencePickerAvailability({...catalog,...patch});assert.equal(availability.disabled,true);assert.equal(availability.canRetry,false);
 }
 assert.match(app,/onReferenceOpen=\{openReferenceChromosome\}/);const openStart=app.indexOf('  async function openReferenceChromosome('),openEnd=app.indexOf('  function retryChromosomeMetadata(',openStart);assert.ok(openStart>=0&&openEnd>openStart);const openBody=app.slice(openStart,openEnd);assert.match(openBody,/ownsChromosomeDescriptor\(sequence,chromosomeMetadataScope.current,state.genome,chromosomeMetadataToken\)/);assert.match(openBody,/navigate\(\{chrom:sequence.name,start:0,end:sequence.size\}\)/);assert.match(openBody,/committedDraftAcceptance.current\?\.historyIndex===historyIndex\)fail\(error.message\)/);
 assert.match(app,/unresolvedResume=\{unresolvedResume\?\.workspaceId===work\?\.id\?unresolvedResume:null\}/);
 assert.match(app,/onRename=\{\(\)=>workspaceCommands.invoke\('workspace.rename'\)\}/);assert.match(app,/renameCommand=\{workspaceCommands.resolve\('workspace.rename'\)\}/);
});

test('reference selector names assembly scope and preserves same-species assembly IDs and original callback',async()=>{
 const calls=[],props={...sidebarProps(),assembly:'hg19',organisms:[{id:'hg19',name:'Human',scientific:'Homo sapiens',assembly:'GRCh37'},{id:'hg38',name:'Human',scientific:'Homo sapiens',assembly:'GRCh38'}],onOrganismChange:value=>calls.push(value)};
 const nodes=all(await sidebarTree(props)),picker=nodes.find(node=>node.type==='select'&&node.props.value==='hg19');assert.ok(picker);assert.equal(picker.props['aria-label'],'Select reference assembly');assert.ok(text(nodes.find(node=>node.props?.className==='sidebar-section')).includes('Reference assembly'));
 const linked=nodes.filter(node=>(picker.props['aria-describedby']||'').split(/\s+/).includes(node.props?.id));assert.match(linked.map(text).join(' '),/browsed reference assembly/);assert.match(linked.map(text).join(' '),/working DNA stays in its workspace/);
 assert.deepEqual(all(picker).filter(node=>node.type==='option').map(node=>[node.props.value,text(node)]),[['hg19','Human · GRCh37'],['hg38','Human · GRCh38']]);assert.deepEqual(calls,[]);picker.props.onChange({target:{value:'hg38'}});assert.deepEqual(calls,['hg38']);assert.equal(props.assembly,'hg19');
});
