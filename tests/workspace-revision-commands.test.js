import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createWorkspaceRevisionCommands} from '../src/workspace-revision-commands.js';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';

function fixture(){
 const calls=[],session=createModalSession(modalOwnerKey('u','A')),conflict={id:'c',status:'open',payload:{sequence:'TT'}},work={id:'A',owner:'u',roles:{},revision:5,conflicts:[conflict],state:{name:'A',genome:'custom',chrom:'x',sequence:'ACGT',annotations:[]}};
 const input={historyIndex:2,readOnlyProject:false,work,user:{id:'u'},state:{...work.state,sequence:'AT'},range:{start:1,end:3},bookmarkName:'  Captured  ',restorePreview:null,workRef:{current:work},statusIdentity:{current:{userId:'u'}},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},navigationPreviewRef:{current:null},queue:{current:Promise.resolve()},captureModalSession:()=>session.capture(),isCurrentModalSession:value=>session.isCurrent(value),action:async(...args)=>{calls.push(['action',...args]);},accept:value=>calls.push(['accept',value]),setModal:value=>{session.intent();calls.push(['modal',value]);},setRestorePreview:value=>{input.restorePreview=value;calls.push(['preview',value]);}};
 for(const name of ['setNotice','fail','setPlaying','setHistoryIndex','setBookmarkName'])input[name]=value=>calls.push([name,value]);
 return {input,calls,session,conflict,create:()=>createWorkspaceRevisionCommands(input)};
}

test('actual revision factory is inert and bookmarks retain render-captured values and callback order',async()=>{
 const f=fixture(),commands=f.create();assert.equal(f.calls.length,0);f.input.bookmarkName='new render';f.input.historyIndex=null;await commands.saveNamedVersion();commands.selectNamedVersion(7);assert.deepEqual(f.calls,[['action','bookmark',{label:'Captured',revision:2},true],['setBookmarkName',''],['setNotice','Named version saved.'],['setPlaying',false],['setHistoryIndex',7]]);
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
 const prior=globalThis.fetch,f=fixture();f.input.historyIndex=null;let release,request;globalThis.fetch=(url,options)=>{request={url,body:JSON.parse(options.body)};return new Promise(resolve=>release=resolve);};try{const pending=f.create().resolvePreservedConflict({...f.conflict,payload:{sequence:'forged'}},'apply-reviewed');assert.deepEqual(request,{url:'/api/workspaces/A/conflicts/c/resolve',body:{revision:5,resolution:'apply-reviewed',payload:{start:1,end:3,sequence:'TT'}}});f.input.statusIdentity.current.userId='other';release({ok:true,json:async()=>({workspace:{id:'A',revision:6}})});await pending;assert.deepEqual(f.calls,[]);}finally{globalThis.fetch=prior;}
});

test('App creates revision commands after committed draft hook and before draft/scientific commands with no new owner stores',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),source=await readFile(new URL('../src/workspace-revision-commands.js',import.meta.url),'utf8'),acceptance=app.indexOf('=useEditorDraftAcceptance('),revision=app.indexOf('=createWorkspaceRevisionCommands('),draft=app.indexOf('=createWorkspaceDraftCommands(');assert.ok(acceptance<revision&&revision<draft);assert.match(app,/onResolve=\{resolvePreservedConflict\}/);assert.match(app,/onConfirm=\{confirmVersionRestore\}/);assert.doesNotMatch(source,/useRef|useState|useEffect|useMemo|new Map/);assert.doesNotMatch(app,/function (undo|previewRestore|restorePreviewCurrent|confirmVersionRestore|resolvePreservedConflict|saveNamedVersion|selectNamedVersion)\(/);
});
