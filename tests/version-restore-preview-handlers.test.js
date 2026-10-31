import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';

const source=await readFile(new URL('../src/workspace-revision-commands.js',import.meta.url),'utf8');
const start=source.indexOf('  function previewRestore('),end=source.indexOf('  async function saveNamedVersion(',start);
assert.ok(start>=0&&end>start);
const body=source.slice(start,end);
function fixture(){
  const session=createModalSession(modalOwnerKey('u','A')),calls=[],pending=[];
  const current={id:'A',owner:'u',revision:5,state:{name:'Source A',genome:'hg38',chrom:'chrA',sequence:'ACGT',annotations:[{id:'note'}],freeformAnnotations:[]}};
  const env={work:current,workRef:{current},user:{id:'u'},statusIdentity:{current:{userId:'u',workspaceId:'A'}},historyIndex:2,readOnlyProject:false,state:{genome:'hg38',chrom:'chrA',sequence:'AT',annotations:[],freeformAnnotations:[]},restorePreview:null};
  env.setModal=value=>{session.intent();calls.push(['modal',value]);};
  env.captureModalSession=()=>session.capture();env.isCurrentModalSession=token=>session.isCurrent(token);
  env.setRestorePreview=value=>{env.restorePreview=value;calls.push(['preview',value]);};
  for(const name of ['setPlaying','setHistoryIndex','setNotice'])env[name]=value=>calls.push([name,value]);
  env.action=(...args)=>{calls.push(['action',...args]);return new Promise((resolve,reject)=>pending.push({resolve,reject}));};
  const handlers=new Function('env',`with(env){${body};return {previewRestore,restorePreviewCurrent,confirmVersionRestore};}`)(env);
  return {env,handlers,calls,pending,session};
}

test('actual restore preview captures source ownership, target and immutable readout summary',()=>{
  const f=fixture();f.handlers.previewRestore();const preview=f.env.restorePreview;
  assert.equal(preview.workspaceId,'A');assert.equal(preview.userId,'u');assert.equal(preview.parentRevision,5);assert.equal(preview.revision,2);
  assert.equal(preview.target,f.env.state);assert.equal(f.handlers.restorePreviewCurrent(),true);
  assert.deepEqual(preview.source,{genome:'hg38',chrom:'chrA',length:4,annotations:1,sketches:0,sequenceUnchanged:false});
  f.env.workRef.current={id:'B',owner:'u',revision:5,state:{genome:'hg19',chrom:'chrB',sequence:'GGGGGGGG'}};
  assert.equal(preview.source.chrom,'chrA');assert.equal(preview.source.length,4);assert.equal(f.handlers.restorePreviewCurrent(),false);
});

test('actual confirmation rejects another workspace even with the identical head revision',async()=>{
  const f=fixture();f.handlers.previewRestore();f.env.workRef.current={...f.env.workRef.current,id:'B'};
  await f.handlers.confirmVersionRestore();assert.equal(f.pending.length,0);
  assert.equal(f.calls.some(([name])=>name==='action'),false);
});

test('actual confirmation rejects changed account, revision, permission or dialog session',async()=>{
  for(const change of ['account','revision','permission','session']){
    const f=fixture();f.handlers.previewRestore();
    if(change==='account')f.env.statusIdentity.current.userId='other';
    if(change==='revision')f.env.workRef.current.revision++;
    if(change==='permission'){f.env.workRef.current.owner='owner';f.env.workRef.current.roles={u:'viewer'};}
    if(change==='session')f.env.setModal('rename');
    const before=f.calls.length;await f.handlers.confirmVersionRestore();assert.equal(f.pending.length,0,change);assert.equal(f.calls.length,before,change);
  }
});

test('actual confirmation consumes the old render once and current success restores one revision',async()=>{
  const f=fixture();f.handlers.previewRestore();const oldRender=f.env.restorePreview;
  const first=f.handlers.confirmVersionRestore(),submitting=f.env.restorePreview;
  assert.equal(submitting.submitting,true);
  // Even an old rendered callback with its old preview and false busy flag is
  // rejected by the synchronously consumed canonical modal-session token.
  f.env.restorePreview=oldRender;await f.handlers.confirmVersionRestore();f.env.restorePreview=submitting;
  assert.equal(f.pending.length,1);assert.deepEqual(f.calls.filter(([name])=>name==='action'),[['action','restore',{revision:2}]]);
  f.env.workRef.current.revision=6;f.pending[0].resolve();await first;
  assert.equal(f.env.restorePreview,null);assert.ok(f.calls.some(([name,value])=>name==='setHistoryIndex'&&value===null));
  assert.ok(f.calls.some(([name,value])=>name==='setNotice'&&value==='Version restored as a new revision.'));
});

test('old restore acknowledgment never closes a newer dialog or announces success on another owner',async()=>{
  for(const change of ['modal','workspace','account']){
    const f=fixture();f.handlers.previewRestore();const promise=f.handlers.confirmVersionRestore();
    if(change==='modal')f.env.setModal('annotations');
    if(change==='workspace')f.env.workRef.current={...f.env.workRef.current,id:'B'};
    if(change==='account')f.env.statusIdentity.current.userId='other';
    const before=f.calls.length;f.pending[0].resolve();await promise;assert.equal(f.calls.length,before,change);
  }
});

test('current failed restore keeps a retryable preview; stale failure cannot replace newer preview',async()=>{
  const f=fixture();f.handlers.previewRestore();const first=f.handlers.confirmVersionRestore();
  f.pending[0].reject(Error('retained action failure'));await first;assert.equal(f.env.restorePreview.submitting,false);assert.equal(f.handlers.restorePreviewCurrent(),true);
  const retry=f.handlers.confirmVersionRestore();f.env.setModal('rename');const before=f.calls.length;
  f.pending[1].reject(Error('old failure'));await retry;assert.equal(f.calls.length,before);
});

test('actual restore dialog uses captured source readouts and current-owner confirmation guard',async()=>{
  const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),dialog=app.slice(app.indexOf('{modal === "restore-preview"'),app.indexOf('{modal === "import"',app.indexOf('{modal === "restore-preview"')));
  const presenter=await readFile(new URL('../src/VersionRestoreDialog.jsx',import.meta.url),'utf8');
  assert.match(dialog,/onConfirm=\{confirmVersionRestore\}/);
  assert.match(dialog,/preview=\{restorePreview\} current=\{restorePreviewCurrent\(\)\} readOnly=\{readOnlyProject\}/);
  assert.match(presenter,/disabled=\{readOnly\|\|!current\|\|preview\.submitting\}/);
  assert.match(presenter,/preview\.source\.chrom/);assert.doesNotMatch(dialog,/work\.state\./);
  assert.match(presenter,/This restoration preview is no longer current/);
});

test('accepted Restore completion hands its exact current canonical saved view to the live presentation',async()=>{
  const f=fixture(),adopted=[];f.env.onRestoreAccepted=(...args)=>adopted.push(args);
  f.handlers.previewRestore();const promise=f.handlers.confirmVersionRestore();
  const event={id:'restore-six',type:'restore',revision:6,userId:'u',payload:{revision:2}},state={...f.env.state,view:{center:1048,span:96,strand:'+',camera:null}},canonical={...f.env.workRef.current,state,revision:6,events:[...Array.from({length:5},(_,index)=>({id:'old-'+index,revision:index+1})),event]};
  f.env.workRef.current=canonical;f.pending[0].resolve({...event});await promise;
  assert.equal(adopted.length,1);assert.equal(adopted[0][0],canonical);assert.equal(adopted[0][1].id,event.id);
});

for(const change of ['new-dialog','workspace','actor','newer-head','wrong-ack'])test('Restore pose handoff refuses '+change+' after an issued completion',async()=>{
  const f=fixture(),adopted=[];f.env.onRestoreAccepted=(...args)=>adopted.push(args);f.handlers.previewRestore();const promise=f.handlers.confirmVersionRestore();
  const event={id:'restore-six',type:'restore',revision:6,userId:'u',payload:{revision:2}},canonical={...f.env.workRef.current,revision:6,events:[...Array.from({length:5},(_,index)=>({id:'old-'+index,revision:index+1})),event]};f.env.workRef.current=canonical;
  if(change==='new-dialog')f.env.setModal('rename');if(change==='workspace')f.env.workRef.current={...canonical,id:'B'};if(change==='actor')f.env.statusIdentity.current.userId='other';if(change==='newer-head')f.env.workRef.current={...canonical,revision:7,events:[...canonical.events,{id:'newer-view',revision:7,type:'view'}]};
  f.pending[0].resolve(change==='wrong-ack'?{...event,id:'different-operation'}:{...event});await promise;assert.equal(adopted.length,0);
});
