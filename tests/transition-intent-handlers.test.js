import {retireDocumentOpenRead} from '../src/document-open-read.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';
import {resolveFeatureContext} from '../shared/feature-context.js';
import {resolveWorkingTarget} from '../shared/working-target.js';
import {createSavedWorkspaceReader} from '../src/use-workspace-saved-read.js';
import {appFunctionSource} from './helpers/app-function-source.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const extract=(start,end)=>{const at=source.indexOf(start),stop=source.indexOf(end,at);assert.ok(at>=0,start);assert.ok(stop>at,end);return source.slice(at,stop);};
const navigation=await readFile(new URL('../src/workspace-navigation.js',import.meta.url),'utf8');
const navExtract=(start,end)=>navigation.slice(navigation.indexOf(start),navigation.indexOf(end,navigation.indexOf(start)));
// Bind the original controller's private pending-intent map and cancellation
// helper too. Ordinary navigation must execute its actual cancellation branch.
const navigationLifecycle=navExtract('const dispatchByController=','// Only original controller').replace(/^export /gm,'');
assert.ok(navigationLifecycle.includes('function retirePreparedNavigation'));
const bodies=navigationLifecycle+extract('  async function changeWorkspace(','  async function browseTracks(')+navExtract('  function frameWorkingDNA(','  return {previewNavigation,')+appFunctionSource(source,'frameGene')+navExtract('  async function navigate(','  async function organismChange(');
function fixture(){
 const calls=[],pending=[],session=createModalSession(modalOwnerKey('u','A'));
 const work={id:'A',owner:'u',state:{start:900000,sequence:'ACGT',view:{center:900002,span:36}}};
 const env={work,workRef:{current:work},user:{id:'u'},authIdentity:{current:{phase:'verified',userId:'u'}},statusIdentity:{current:{userId:'u',workspaceId:'A'}},historyIndex:null,state:{genome:'hg38',chrom:'chrA',browsingReference:false},inspectionDocument:{start:50,sequence:'AAAAAA',view:{center:53}},loadGeneration:{current:4},viewTimer:{current:null},gestureSamples:{current:[1]},navigationPreviewRef:{current:{pending:true}},viewRef:{current:{center:1}},viewDirty:{current:false},inviteRole:'viewer',location:{origin:'http://example.test'},trackData:{tracks:[]},selected:null,shownView:{center:10},workingTargets:{current:new Map()},search:'sentinel'};
 env.inviteFlight={current:null};env.retireDocumentOpenRead=retireDocumentOpenRead;env.documentOpenRead={current:null};
 for(const name of ['setInviteStatus','setInviteEffectiveRole','setInviteRole','setHistoryIndex','setStream','setInvite','setNotice','setMatches','setSearch','setNavigationPreview','setBusy','setLocalBrowse','setView','setReplayView','setSelected','updateView','restoreWorkingTarget','previewNavigation','finishNavigation','accept','fail'])env[name]=(...args)=>calls.push([name,...args]);
 env.playing=true;env.setPlaying=value=>{env.playing=value;};
 env.setModal=value=>{session.intent();calls.push(['setModal',value]);};env.captureModalSession=()=>session.capture();env.isCurrentModalSession=token=>session.isCurrent(token);env.invalidateModalOwner=(u,w)=>session.observeOwner(modalOwnerKey(u,w));
 env.browsingState=state=>state;env.resolveFeatureContext=resolveFeatureContext;env.resolveWorkingTarget=resolveWorkingTarget;env.committedDraftAcceptance={get current(){return {historyIndex:env.historyIndex};}};env.readCommittedDraftAcceptance=()=>env.committedDraftAcceptance.current;
 env.pauseReadRetryRecovery=identity=>calls.push(['sync-pause',identity,true]);
 env.api=(...args)=>new Promise((resolve,reject)=>pending.push({args,resolve,reject}));env.action=(...args)=>{calls.push(['action',...args]);return Promise.resolve();};
 env.savedReader=createSavedWorkspaceReader({owner:{current:{alive:true}},workRef:env.workRef,statusIdentity:env.statusIdentity,authIdentity:env.authIdentity,loadGeneration:env.loadGeneration,readAccept:()=>env.accept,setStatus(){},request:(...args)=>env.api(...args)});env.readSavedWorkspace=env.savedReader.readSavedWorkspace;
 const handlers=new Function('env',`with(env){${bodies};return {changeWorkspace,share,frameWorkingDNA,frameOpenedDNA,frameGene,navigate};}`)(env);
 return {env,handlers,calls,pending};
}
test('actual workspace handler ignores reverse-order destination responses and stale failures/account results',async()=>{
 const f=fixture(),b=f.handlers.changeWorkspace({target:{value:'B'}}),c=f.handlers.changeWorkspace({target:{value:'C'}});
 f.pending[1].resolve({id:'C'});await c;f.pending[0].resolve({id:'B'});await b;
 assert.deepEqual(f.calls.filter(x=>x[0]==='accept'),[['accept',{id:'C'}]]);
 const old=f.handlers.changeWorkspace({target:{value:'D'}});f.env.statusIdentity.current.userId='other';f.pending[2].reject(Error('old error'));await old;
 assert.equal(f.calls.some(x=>x[0]==='fail'),false);
});

test('actual destination503 keeps current inspection then explicit one-GET retry pauses exact target before adoption',async()=>{
 const playback=fixture(),held=playback.handlers.changeWorkspace({target:{value:'B'}});assert.equal(playback.env.playing,false,'Handoff stops playback before read completion');playback.pending[0].resolve({id:'B'});await held;
 const f=fixture();f.env.historyIndex=2;const pending=f.handlers.changeWorkspace({target:{value:'B'}});f.pending[0].reject(Object.assign(Error('Saved B unavailable'),{status:503}));await pending;assert.equal(f.env.workRef.current.id,'A');assert.equal(f.calls.some(c=>c[0]==='setHistoryIndex'),false);const retry=f.env.savedReader.retrySavedWorkspace();assert.deepEqual(f.pending[1].args,['/workspaces/B']);f.pending[1].resolve({id:'B'});await retry;const paused=f.calls.findIndex(c=>c[0]==='sync-pause'),accepted=f.calls.findIndex(c=>c[0]==='accept');assert.ok(paused>=0&&paused<accepted);assert.deepEqual(f.calls[paused],['sync-pause',{workspaceId:'B',userId:'u'},true]);assert.deepEqual(f.calls[accepted][2],{readOnlyRefresh:true});assert.equal(f.pending.length,2);
});
test('actual Share and Replace suppress stale modal/account/workspace completions and preserve issued request identity',async()=>{
 for(const mode of ['modal','workspace','account','new-share']){
  const f=fixture(),first=f.handlers.share(mode==='workspace');assert.equal(f.pending[0].args[0],'/workspaces/A/invite');
  if(mode==='modal')f.env.setModal('annotations');
  if(mode==='workspace')f.handlers.changeWorkspace({target:{value:'B'}});
  if(mode==='account')f.env.statusIdentity.current.userId='other';
  if(mode==='new-share')f.handlers.share();
  f.pending[0].resolve({invite:'oldA',role:'viewer'});await first;assert.equal(f.calls.some(x=>x[0]==='setInvite'&&x[1].includes('oldA')),false,mode);
 }
 const f=fixture(),p=f.handlers.share();assert.equal(f.pending[0].args[1],undefined,'opening Share is GET only');f.pending[0].resolve({invite:'validA',role:'viewer'});await p;
 assert.deepEqual(f.calls.filter(x=>x[0]==='setInvite').at(-1),['setInvite','http://example.test/?invite=validA']);assert.ok(f.calls.some(x=>x[0]==='setModal'&&x[1]==='share'));
});
test('actual working frame uses canonical A bounds, supersedes pending B and restores cache only on true handoff',()=>{
 const f=fixture();f.handlers.frameOpenedDNA();assert.equal(f.env.viewRef.current.center,900002);assert.equal(f.env.loadGeneration.current,5);assert.equal(f.env.navigationPreviewRef.current,null);assert.equal(f.calls.some(x=>x[0]==='restoreWorkingTarget'),false);
 f.env.state.browsingReference=true;f.handlers.frameOpenedDNA();assert.equal(f.calls.filter(x=>x[0]==='restoreWorkingTarget').length,1);
 f.env.workingTargets.current.set('A',{status:'unavailable',workspaceId:'A',userId:'u',strand:'-'});f.handlers.frameOpenedDNA();assert.equal(f.env.viewRef.current.strand,'-','Owned original display strand survives unavailable range mapping');
 const events=f.calls.filter(x=>x[0]==='action');assert.ok(events.every(x=>x[1]==='view'));
 f.env.historyIndex=2;const generation=f.env.loadGeneration.current;f.handlers.frameOpenedDNA();assert.equal(f.env.loadGeneration.current,generation);assert.equal(f.calls.filter(x=>x[0]==='action').length,events.length);assert.equal(f.calls.at(-1)[0],'setReplayView');
});
test('actual replay navigation exits before queue/cache/selection/preview/action mutation',async()=>{
 const f=fixture();f.env.historyIndex=3;const before=structuredClone({generation:f.env.loadGeneration.current,view:f.env.viewRef.current,preview:f.env.navigationPreviewRef.current,gestures:f.env.gestureSamples.current});
 await f.handlers.navigate({genome:'hg38',chrom:'chrB',start:1,end:2});
 assert.deepEqual(f.calls.map(x=>x[0]),['setNotice']);assert.equal(f.pending.length,0);assert.deepEqual({generation:f.env.loadGeneration.current,view:f.env.viewRef.current,preview:f.env.navigationPreviewRef.current,gestures:f.env.gestureSamples.current},before);assert.equal(f.env.workingTargets.current.size,0);
});
test('actual explicit Gene frame navigates selected source B with gene view, same-locus stays local and replay stays historical',async()=>{
 const f=fixture();f.env.selected={kind:'genes',genome:'hg19',chrom:'chrB',start:200,end:300};
 await f.handlers.frameGene();const preview=f.calls.find(x=>x[0]==='previewNavigation');assert.equal(preview[2].genome,'hg19');assert.equal(preview[2].chrom,'chrB');assert.equal(preview[2].view.geneView,true);assert.equal(preview[2].view.center,250);
 f.calls.length=0;f.env.selected={...f.env.selected,genome:'hg38',chrom:'chrA'};await f.handlers.frameGene();assert.equal(f.calls[0][0],'updateView');
 f.calls.length=0;f.env.historyIndex=2;await f.handlers.frameGene();assert.deepEqual(f.calls.map(x=>x[0]),['setNotice']);
});
test('actual workspace handler rejects mismatched response identity',async()=>{
 const f=fixture(),p=f.handlers.changeWorkspace({target:{value:'B'}});f.pending[0].resolve({id:'wrong'});await p;
 assert.equal(f.calls.some(x=>x[0]==='accept'),false);assert.match(f.calls.find(x=>x[0]==='fail')[1],/does not match/);
});
test('actual valid Replace stays in current modal, stale invitation errors are ignored and nonowner never dispatches',async()=>{
 const f=fixture(),p=f.handlers.share(true);assert.deepEqual(f.pending[0].args[1],{role:'viewer'});f.pending[0].resolve({invite:'rotated',role:'viewer'});await p;
 assert.equal(f.calls.filter(x=>x[0]==='setInvite').length,1);assert.equal(f.calls.some(x=>x[0]==='setModal'&&x[1]==='share'),false);
 const old=f.handlers.share();f.env.setModal('auth');f.pending[1].reject(Error('obsolete'));await old;assert.equal(f.calls.some(x=>x[0]==='fail'),false);
 f.env.workRef.current={...f.env.workRef.current,owner:'other'};await f.handlers.share();assert.equal(f.pending.length,2);assert.match(f.calls.find(x=>x[0]==='fail')[1],/Only the project owner/);
});
test('actual canonical frame suppresses delayed view errors after newer navigation/account intent',async()=>{
 for(const kind of ['navigation','account']){
  const f=fixture();let reject;f.env.action=()=>new Promise((_,no)=>{reject=no;});f.handlers.frameOpenedDNA();
  if(kind==='navigation')f.env.loadGeneration.current++;else f.env.statusIdentity.current.userId='other';
  reject(Error('obsolete view'));await Promise.resolve();assert.equal(f.calls.some(x=>x[0]==='fail'),false);
 }
});
test('actual Gene navigation cannot finish or replace selection after newer destination intent',async()=>{
 const f=fixture();f.env.selected={kind:'genes',genome:'hg19',chrom:'chrB',start:200,end:300};let release;
 f.env.action=()=>new Promise(resolve=>{release=resolve;});const p=f.handlers.frameGene();f.env.loadGeneration.current++;release();await p;
 assert.equal(f.calls.some(x=>x[0]==='finishNavigation'||x[0]==='setSelected'),false);
 f.calls.length=0;f.env.selected={kind:'genes',genome:'',chrom:'chrB',start:200,end:300};await f.handlers.frameGene();assert.deepEqual(f.calls.map(x=>x[0]),['setNotice']);
});
test('actual Gene outer catch cannot reannounce obsolete navigation failure',async()=>{
 for(const mode of ['navigation','account','workspace']){
  const f=fixture();f.env.selected={kind:'genes',genome:'hg19',chrom:'chrB',start:200,end:300};let reject;
  f.env.action=()=>new Promise((_,no)=>{reject=no;});const pending=f.handlers.frameGene();
  if(mode==='navigation')f.env.loadGeneration.current++;
  if(mode==='account')f.env.statusIdentity.current.userId='other';
  if(mode==='workspace')f.env.workRef.current={...f.env.workRef.current,id:'other'};
  reject(Error('obsolete browse'));await pending;assert.equal(f.calls.some(x=>x[0]==='fail'),false,mode);
 }
});
