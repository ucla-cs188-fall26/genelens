import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createWorkspaceRevisionCommands} from '../src/workspace-revision-commands.js';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {initialState,applyAction} from '../shared/model.js';

function fixture(){
 const calls=[],session=createModalSession(modalOwnerKey('u','A')),conflict={id:'c',status:'open',payload:{sequence:'TT'}},work={id:'A',owner:'u',roles:{},revision:5,conflicts:[conflict],state:{name:'A',genome:'custom',chrom:'x',sequence:'ACGT',annotations:[]}};
 const input={historyIndex:2,readOnlyProject:false,work,user:{id:'u'},state:{...work.state,sequence:'AT'},range:{start:1,end:3},bookmarkName:'  Captured  ',restorePreview:null,workRef:{current:work},statusIdentity:{current:{userId:'u'}},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},navigationPreviewRef:{current:null},queue:{current:Promise.resolve()},captureModalSession:()=>session.capture(),isCurrentModalSession:value=>session.isCurrent(value),action:async(...args)=>{calls.push(['action',...args]);},accept:value=>calls.push(['accept',value]),setModal:value=>{session.intent();calls.push(['modal',value]);},setRestorePreview:value=>{input.restorePreview=value;calls.push(['preview',value]);}};
 input.bookmarkNameIntent={current:0};
 for(const name of ['setNotice','fail','setPlaying','setHistoryIndex','setBookmarkName'])input[name]=value=>calls.push([name,value]);
 return {input,calls,session,conflict,create:()=>createWorkspaceRevisionCommands(input)};
}

// Only the two issued-Apply fixtures enter the real prepare/receipt path. Other
// original revision tests keep their original inputs and refusal controls.
function prepareOriginalConflict(f,conflict=f.conflict){
 const initial=initialState(),load={id:'original-load',type:'load',revision:1,userId:'u',payload:{genome:'custom',chrom:'x',start:0,sequence:'ACGT',source:'SIMULATED'}};
 Object.assign(f.input.work,{initial,events:[load,...Array.from({length:4},(_,index)=>({id:'original-view-'+index,type:'view',revision:index+2,payload:{}}))],state:applyAction(initial,load)});
 f.input.state=f.input.work.state;f.conflict.parentRevision=0;
 f.input.selectionIntent=createSelectionIntent();f.input.exactSelectionScope={};
 const commands=f.create(),prepared=commands.preparePreservedConflict(conflict,{isReviewCurrent:()=>true});
 assert.equal(prepared.prepared,true,prepared.reason);return {commands,receipt:prepared.receipt};
}
test('actual revision factory is inert and bookmarks retain render-captured values and callback order',async()=>{
 const f=fixture();f.input.committedDraftAcceptance.current.historyIndex=2;const commands=f.create();assert.equal(f.calls.length,0);f.input.bookmarkName='new render';f.input.historyIndex=null;await commands.saveNamedVersion();commands.selectNamedVersion(7);assert.deepEqual(f.calls,[['action','bookmark',{label:'Captured',revision:2},true],['setBookmarkName',''],['setNotice','Named version saved.'],['setPlaying',false],['setHistoryIndex',7]]);
});

test('actual factory restore needs committed preview render and synchronously consumes the canonical modal session',async()=>{
 const f=fixture(),first=f.create();first.previewRestore();const preview=f.input.restorePreview;assert.equal(preview.parentRevision,5);assert.equal(first.restorePreviewCurrent(),false,'the old render must not read a newer state snapshot');const commands=f.create();assert.equal(commands.restorePreviewCurrent(),true);let release;f.input.action=(...args)=>{f.calls.push(['action',...args]);return new Promise(resolve=>release=resolve);};const pendingCommands=f.create(),one=pendingCommands.confirmVersionRestore();await pendingCommands.confirmVersionRestore();assert.equal(f.calls.filter(c=>c[0]==='action').length,1);assert.equal(f.input.restorePreview.submitting,true);release();await one;assert.equal(f.input.restorePreview,null);assert.deepEqual(f.calls.slice(-5).map(c=>c[0]),['setHistoryIndex','setPlaying','modal','preview','setNotice']);
});

test('actual queued undo reads canonical authority after the queue without allocating another queue or accepting stale work',async()=>{
 const f=fixture();f.input.historyIndex=null;let release;f.input.queue.current=new Promise(resolve=>release=resolve);const commands=f.create(),pending=commands.undo();f.input.statusIdentity.current.userId='other';release();await pending;assert.deepEqual(f.calls,[]);assert.equal(f.input.workRef.current,f.input.work);
});

test('actual restore completion cannot close a newer modal or clear its replacement preview',async()=>{
 const f=fixture();f.create().previewRestore();let release;f.input.action=()=>new Promise(resolve=>release=resolve);const pending=f.create().confirmVersionRestore();f.input.setModal('rename');const replacement={workspaceId:'B'};f.input.setRestorePreview(replacement);const before=f.calls.length;release();await pending;assert.equal(f.calls.length,before);assert.equal(f.input.restorePreview,replacement);
});

test('actual conflict factory dispatches canonical payload and ignores late response after actor transition',async()=>{
 const prior=globalThis.fetch,f=fixture();f.input.historyIndex=null;let release,request;globalThis.fetch=(url,options)=>{request={url,body:JSON.parse(options.body)};return new Promise(resolve=>release=resolve);};try{const prepared=prepareOriginalConflict(f,{...f.conflict,payload:{sequence:'forged'}}),pending=prepared.commands.applyPreparedConflict(prepared.receipt);await Promise.resolve();assert.deepEqual(request,{url:'/api/workspaces/A/conflicts/c/resolve',body:{revision:5,resolution:'apply-reviewed',payload:{start:1,end:3,sequence:'TT'}}});f.input.statusIdentity.current.userId='other';release({ok:true,json:async()=>({workspace:{id:'A',revision:6}})});await pending;assert.deepEqual(f.calls,[]);}finally{globalThis.fetch=prior;}
});

test('both bookmark inputs use actual synchronous shared field-intent handler including same-value ABA',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),marker='const changeBookmarkName=',start=app.indexOf(marker),end=app.indexOf('\n',start);assert.ok(start>=0&&end>start);const expression=app.slice(start+marker.length,end).trim().replace(/;$/,''),bookmarkNameIntent={current:0},values=[],change=Function('bookmarkNameIntent','setBookmarkName',`return (${expression});`)(bookmarkNameIntent,value=>values.push(value));change({target:{value:'A'}});change({target:{value:'B'}});change({target:{value:'A'}});assert.equal(bookmarkNameIntent.current,3);assert.deepEqual(values,['A','B','A']);assert.equal((app.match(/onBookmarkNameChange=\{changeBookmarkName\}/g)||[]).length,2);assert.doesNotMatch(app,/onBookmarkNameChange=\{event=>setBookmarkName/);
});

test('held named save keeps captured durable payload but cannot clear a newer field intent including ABA',async()=>{
 for(const value of ['New value','  Captured  ']){const f=fixture();f.input.committedDraftAcceptance.current.historyIndex=2;let resolve;f.input.action=(...args)=>{f.calls.push(['action',...args]);return new Promise(yes=>resolve=yes);};const pending=f.create().saveNamedVersion();f.input.bookmarkNameIntent.current++;f.input.bookmarkName='Away';f.input.bookmarkNameIntent.current++;f.input.bookmarkName=value;resolve();await pending;assert.deepEqual(f.calls,[['action','bookmark',{label:'Captured',revision:2},true]]);assert.equal(f.input.bookmarkName,value);}
});

test('named save late ACK cannot clear or notify a different workspace actor navigation or historical frame',async()=>{
 for(const owner of ['workspace','actor','navigation','history']){const f=fixture();f.input.committedDraftAcceptance.current.historyIndex=2;let resolve;f.input.action=()=>new Promise(yes=>resolve=yes);const pending=f.create().saveNamedVersion();if(owner==='workspace')f.input.workRef.current={...f.input.work,id:'B'};if(owner==='actor')f.input.statusIdentity.current={userId:'other'};if(owner==='navigation')f.input.loadGeneration.current++;if(owner==='history')f.input.committedDraftAcceptance.current.historyIndex=3;resolve();await pending;assert.deepEqual(f.calls,[]);assert.equal(f.input.bookmarkName,'  Captured  ');}
});

test('successful owned clear consumes field intent before an older parallel completion',async()=>{
 const f=fixture();f.input.committedDraftAcceptance.current.historyIndex=2;const releases=[];f.input.action=(...args)=>{f.calls.push(['action',...args]);return new Promise(resolve=>releases.push(resolve));};const commands=f.create(),first=commands.saveNamedVersion(),second=commands.saveNamedVersion();assert.equal(releases.length,2);releases[1]();await second;assert.equal(f.input.bookmarkNameIntent.current,1);releases[0]();await first;assert.equal(f.calls.filter(call=>call[0]==='setBookmarkName').length,1);assert.equal(f.calls.filter(call=>call[0]==='setNotice').length,1);assert.equal(f.calls.filter(call=>call[0]==='action').length,2,'issued durable saves are not retracted');
});

test('failed named save retains input intent and never clears or announces success',async()=>{
 const f=fixture();f.input.committedDraftAcceptance.current.historyIndex=2;let issued=0;f.input.action=async()=>{issued++;throw Error('Durability rejected');};await f.create().saveNamedVersion();assert.equal(issued,1);assert.deepEqual(f.calls,[]);assert.equal(f.input.bookmarkNameIntent.current,0);assert.equal(f.input.bookmarkName,'  Captured  ');
});

test('retained pre-input save callback cannot clear same-turn newer name before React rerenders',async()=>{
 const f=fixture();f.input.committedDraftAcceptance.current.historyIndex=2;const old=f.create();f.input.bookmarkNameIntent.current++;f.input.bookmarkName='New name before render';await old.saveNamedVersion();assert.deepEqual(f.calls,[['action','bookmark',{label:'Captured',revision:2},true]]);assert.equal(f.input.bookmarkName,'New name before render');
});

test('App creates revision commands after committed draft hook and before draft/scientific commands with no new owner stores',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),source=await readFile(new URL('../src/workspace-revision-commands.js',import.meta.url),'utf8'),acceptance=app.indexOf('=useEditorDraftAcceptance('),revision=app.indexOf('=createWorkspaceRevisionCommands('),draft=app.indexOf('=createWorkspaceDraftCommands(');assert.ok(acceptance<revision&&revision<draft);assert.match(app,/onResolve=\{resolvePreservedConflict\}/);assert.match(app,/onConfirm=\{confirmVersionRestore\}/);assert.doesNotMatch(source,/useRef|useState|useEffect|useMemo|new Map/);assert.doesNotMatch(app,/function (undo|previewRestore|restorePreviewCurrent|confirmVersionRestore|resolvePreservedConflict|saveNamedVersion|selectNamedVersion)\(/);
});

test('retained A bookmark save and selection cannot adopt B before invocation',async()=>{
 const f=fixture();f.input.committedDraftAcceptance.current.historyIndex=2;
 const outgoing=[];f.input.action=async(type,payload)=>{outgoing.push({workspaceId:f.input.workRef.current.id,type,payload});};
 const old=f.create();f.input.workRef.current={...f.input.work,id:'B',revision:9};
 await old.saveNamedVersion();old.selectNamedVersion(2);
 assert.deepEqual(outgoing,[],'no A label/revision may be submitted against B');assert.deepEqual(f.calls,[]);
});

test('revision siblings reject retired workspace/history ABA before any action or presentation',async()=>{
 for(const transition of ['workspace','history']){
  const f=fixture();f.input.historyIndex=null;
  const captured={},current={value:captured};f.input.isCurrentInteraction=()=>current.value===captured;
  const old=f.create();
  if(transition==='workspace'){f.input.workRef.current={...f.input.work,id:'B'};current.value={};f.input.workRef.current=f.input.work;}
  else{f.input.committedDraftAcceptance.current.historyIndex=2;current.value={};f.input.committedDraftAcceptance.current.historyIndex=null;}
  await old.saveNamedVersion();old.selectNamedVersion(2);await old.resolvePreservedConflict(f.conflict,'apply-reviewed');
  assert.deepEqual(f.calls,[],transition);
 }
});

test('issued bookmark keeps its durable result but history ABA cannot clear field or announce success',async()=>{
 const f=fixture();f.input.committedDraftAcceptance.current.historyIndex=2;
 let current=true,release;f.input.isCurrentInteraction=()=>current;
 f.input.action=(...args)=>{f.calls.push(['action',...args]);return new Promise(resolve=>release=resolve);};
 const pending=f.create().saveNamedVersion();assert.equal(typeof release,'function');
 current=false;release({id:'original-bookmark'});await pending;
 assert.deepEqual(f.calls,[['action','bookmark',{label:'Captured',revision:2},true]]);
 assert.equal(f.input.bookmarkNameIntent.current,0);
});

test('issued conflict history ABA suppresses late error and accepts current owned success',async()=>{
 const prior=globalThis.fetch;
 try{
  for(const outcome of ['retired-error','current-success']){
   const f=fixture();f.input.historyIndex=null;let current=true,reject,resolve,request;
   f.input.isCurrentInteraction=()=>current;
   globalThis.fetch=(url,options)=>{request={url,body:JSON.parse(options.body)};return new Promise((yes,no)=>{resolve=yes;reject=no;});};
   const prepared=prepareOriginalConflict(f),pending=prepared.commands.applyPreparedConflict(prepared.receipt);await Promise.resolve();
   assert.equal(request.url,'/api/workspaces/A/conflicts/c/resolve');assert.equal(request.body.payload.sequence,'TT');
   if(outcome==='retired-error'){current=false;reject(Error('retired conflict failure'));}
   else resolve({ok:true,json:async()=>({workspace:{...f.input.work,revision:6}})});
   await pending;
   if(outcome==='retired-error')assert.deepEqual(f.calls,[]);
   else assert.equal(f.calls[0][0],'accept');
  }
 }finally{globalThis.fetch=prior;}
});

test('actual legacy factory uses exact native original request and releases its original response after accept',async()=>{const f=fixture();f.input.historyIndex=null;const response={workspace:{id:'A',revision:6}},seen=[];f.input.publicationOwner={readLegacyUndoAction:async(...args)=>{seen.push(args);return response;},releaseDocumentResponse:value=>seen.push(['release',value])};f.input.readFollowing=()=> 'peer';await f.create().undo(true);assert.equal(seen[0][0],f.input.work);assert.deepEqual(seen[0][1],{redo:true});assert.equal(seen[0][2].isCurrent(),true);assert.equal(seen[0][2].canPublish(),true);assert.equal(seen[0][2].readFollowing(),'peer');assert.deepEqual(f.calls,[['accept',response.workspace],['setNotice','Your change was redone.']]);assert.deepEqual(seen[1],['release',response.workspace]);});

test('actual original conflict factory binds reviewed request native transport and cleans after original attempt',async()=>{const f=fixture();f.input.historyIndex=null;const seen=[],response={workspace:{id:'A',revision:6}};f.input.publicationOwner={readConflictResolution:(...args)=>{seen.push(args);return Promise.resolve(response);},releaseDocumentResponse:value=>seen.push(['release',value])};f.input.readFollowing=()=> 'peer';const result=await f.create().resolvePreservedConflict(f.conflict,'keep-current');assert.deepEqual(result,{issued:true,outcome:'response'});assert.equal(seen[0][0],f.input.work);assert.equal(seen[0][1],f.conflict.id);assert.deepEqual(seen[0][2],{revision:5,resolution:'keep-current',payload:{start:1,end:3,sequence:'TT'}});assert.equal(seen[0][3].isCurrent(),true);assert.equal(seen[0][3].canPublish(),true);assert.equal(seen[0][3].readFollowing(),'peer');assert.deepEqual(f.calls,[['accept',response.workspace]]);assert.deepEqual(seen[1],['release',response.workspace]);});
