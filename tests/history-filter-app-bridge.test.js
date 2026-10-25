import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {useMemo,useRef,act} from 'react';
import {initialState} from '../shared/model.js';
import {createModalSession} from '../shared/modal-session.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {settingsDestinationPanel} from '../shared/workspace-settings-destinations.js';
import {workspaceCommandSurface} from '../shared/workspace-command-surfaces.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser'),source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),app=ast.program.body.find(node=>node.type==='ExportDefaultDeclaration').declaration;
const declarations=names=>app.body.body.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(row=>names.includes(row.id.name))).map(node=>source.slice(node.start,node.end)).join('\n');
const functions=names=>app.body.body.filter(node=>node.type==='FunctionDeclaration'&&names.includes(node.id.name)).map(node=>source.slice(node.start,node.end)).join('\n');
const ownerFactory=Function('useMemo','useRef','surfaceSession','surfaceActor','surfaceWorkspace','captureModalSession','authIdentity','statusIdentity','workRef','isCurrentModalSession',declarations(['historyFilterOwner','historyFilterModal','historyFilterIntent','historyFilterOpening'])+'\n'+functions(['isCurrentHistoryFilterOwner'])+'\nreturn {filterOwner:historyFilterOwner,filterOpening:historyFilterOpening,isCurrentFilterOwner:isCurrentHistoryFilterOwner,historyFilterIntent:typeof historyFilterIntent==="undefined"?undefined:historyFilterIntent};');

test('actual App private History owner survives neutral clone/history changes and denies verified actor/modal ABA before React',async()=>{
 const session={phase:'verified',userId:'SIMULATED-A'},authIdentity={current:session},statusIdentity={current:{userId:session.userId}},workRef={current:{id:'SIMULATED-work'}},modal=createModalSession('history'),initial=initialState();let owner;
 await mountedChrome('WorkspaceHistoryPanel',{open:true,historyInitial:initial,events:[],headRevision:0,historyIndex:null,diff:[],bookmarks:[],bookmarkName:'',speed:1,diffFrom:0},async({env,render})=>{
  const select=()=>env.nativeNodes().find(row=>row.tag==='select'&&row.props['aria-label']==='Filter recorded actions');
  const firstOwner=owner,old=select().props.onChange;
  await render({historyInitial:structuredClone(initial),historyIndex:0});assert.ok(owner===firstOwner,'actual App owner excludes initial/header/history presentation');
  await act(async()=>old({target:{value:'analysis'}}));assert.equal(select().props.value,'analysis');
  const afterChoice=select().props.onChange;authIdentity.current={phase:'verified',userId:'SIMULATED-B'};
  await act(async()=>afterChoice({target:{value:'edits'}}));assert.equal(select().props.value,'analysis');
  authIdentity.current=session;modal.intent();await act(async()=>afterChoice({target:{value:'edits'}}));assert.equal(select().props.value,'analysis');
 },{useProps:props=>{const bound=ownerFactory(useMemo,useRef,session,session.userId,'SIMULATED-work',()=>modal.capture(),authIdentity,statusIdentity,workRef,ticket=>modal.isCurrent(ticket));owner=bound.filterOwner;return {...props,...bound};}});
});

test('actual App exact History settings route reveals local replay presentation without view/science writes or revision changes',()=>{
 const session={phase:'verified',userId:'SIMULATED-A'},authIdentity={current:session},work={id:'SIMULATED-work',revision:0,events:[],state:initialState()},workRef={current:work},settingsSourceOwner={},scientificTaskOwner={},latest={current:null},panelLatest={current:null},committedSettingsSourceOwner={current:settingsSourceOwner};let request,presentation;const ledger=[],historyIndex=0;
 const names=['isCommandOwnerCurrent','settingsDestinationLatest','setSettingsDestinationRequest','setContextMenu','committedSettingsSourceOwner','settingsSourceOwner','settingsSourceGuard','workRef','authIdentity','commandSession','setAutomationOpen','setMenuOpen','setModal','scientificTaskOwner','scientificTaskPanelLatest','setScientificTaskPanel','setHistoryPresentation','historyPresentationOwner','surfaceSession','surfaceActor','surfaceWorkspace','loadGeneration','surfaceGeneration','statusIdentity'];
 const values=[()=>authIdentity.current===session,latest,value=>{request=value;},()=>{},committedSettingsSourceOwner,settingsSourceOwner,createSettingsSourceGuard(work),workRef,authIdentity,session,()=>{throw Error('wrong surface');},()=>{throw Error('wrong surface');},()=>{ledger.push('modal');},scientificTaskOwner,panelLatest,value=>{presentation=value;},value=>{presentation=value;},scientificTaskOwner,session,session.userId,work.id,{current:1},1,{current:{userId:session.userId}}];
 const api=Function(...names,functions(['openSettingsDestination','showScientificTaskPanel','showHistoryFilterPanel'])+'\nreturn {openSettingsDestination};')(...values);
 for(const id of ['settings.history.action-filter','settings.history.actor-filter','settings.history.clear-filters']){
  assert.equal(settingsDestinationPanel(id),'history');assert.deepEqual(workspaceCommandSurface(id),{kind:'ordinary',id:'history',intent:'open'});
  api.openSettingsDestination(id,'history');assert.equal(request.id,id);assert.ok(presentation.owner===scientificTaskOwner);assert.equal(request.isCurrent(),true);assert.equal(presentation.isCurrent(),true);
 }
 assert.equal(historyIndex,0);assert.ok(workRef.current===work);assert.deepEqual(ledger,['modal','modal','modal'],'each explicit History arrival closes the prior modal without a recorded action');
 const old=request;authIdentity.current={phase:'verified',userId:'SIMULATED-B'};assert.equal(old.isCurrent(),false);const original=presentation;api.openSettingsDestination('settings.history.actor-filter','history');assert.ok(presentation===original);
 // Structural evidence is actual returned App JSX, not a fabricated wrapper.
 const history=source.indexOf('<WorkspaceHistoryPanel '),provider=source.lastIndexOf('<SettingsDestinationProvider ',history);
 assert.match(source.slice(provider,history),/panel="history" open=\{historyVisible&&shownPanel==='history'\}/);
 assert.match(source.slice(history,history+350),/open=\{historyVisible&&shownPanel==='history'\}/);
 assert.doesNotMatch(source.slice(provider,history),/historyIndex === null/);
 assert.match(source.slice(history,source.indexOf('<AdvancedRangeEditor',history)),/<\/SettingsDestinationProvider>\s*\{shownPanel === "edit" && advancedEditing \? \(/);
});


test('actual App local History presentation remains visible across a historical revision change',()=>{
 const declaration=app.body.body.find(node=>node.type==='VariableDeclaration'&&node.declarations.some(row=>row.id.name==='shownPanel')).declarations.find(row=>row.id.name==='shownPanel'),expression=source.slice(declaration.init.start,declaration.init.end);
 const selectedOwner={},nextRevisionOwner={},presentation={panel:'history',owner:selectedOwner,isCurrent:()=>true},localOwner={},local={owner:localOwner,isCurrent:()=>true};
 const resolve=Function('scientificTaskPanel','scientificTaskOwner','historyIndex','panel','state','historyPresentation','historyPresentationOwner','return ('+expression+');');
 assert.equal(resolve(presentation,selectedOwner,1,'explore',{view:{panel:'explore'}},local,localOwner),'history');
 assert.equal(resolve(presentation,nextRevisionOwner,2,'explore',{view:{panel:'explore'}},local,localOwner),'history','ordinary revision choice must not lose explicitly opened History to a recorded non-History panel');
});


test('actual generic panel retirement invalidates retained History filter callbacks before React without clearing private choices',async()=>{
 const session={phase:'verified',userId:'SIMULATED-A'},authIdentity={current:session},statusIdentity={current:{userId:session.userId}},workRef={current:{id:'SIMULATED-work'}},modal=createModalSession('history'),initial=initialState();let bound;
 await mountedChrome('WorkspaceHistoryPanel',{open:true,historyInitial:initial,events:[],headRevision:0,historyIndex:null,diff:[],bookmarks:[],bookmarkName:'',speed:1,diffFrom:0},async({env})=>{
  const select=()=>env.nativeNodes().find(row=>row.tag==='select'&&row.props['aria-label']==='Filter recorded actions');
  await act(async()=>select().props.onChange({target:{value:'analysis'}}));const old=select().props.onChange;
  const names=['historyFilterIntent','setHistoryPresentation','scientificDestinationEpoch','scientificDestinationLatest','setScientificDestinationRequest','retireSettingsDestination','scientificTaskPanelLatest','setScientificTaskPanel'];
  const retire=Function(...names,functions(['retireScientificDestination'])+';return retireScientificDestination;')(bound.historyFilterIntent,()=>{},{current:0},{current:null},()=>{},()=>{},{current:null},()=>{});
  retire(true);await act(async()=>old({target:{value:'edits'}}));assert.equal(select().props.value,'analysis','new explicit panel/command intent retires old filters before a React commit');
 },{useProps:props=>{bound=ownerFactory(useMemo,useRef,session,session.userId,'SIMULATED-work',()=>modal.capture(),authIdentity,statusIdentity,workRef,ticket=>modal.isCurrent(ticket));return {...props,...bound};}});
});
