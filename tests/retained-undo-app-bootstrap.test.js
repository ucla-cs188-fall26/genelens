import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const start=source.indexOf('    readCanonical:()=>{'),end=source.indexOf('\n    sendUndo:',start);
assert.ok(start>=0&&end>start);
const callback=source.slice(start+'    readCanonical:'.length,end).trim().replace(/,$/,'');
function reader(options={}){
 const {current,actor,workspaceId,userId}={current:null,actor:'u',userId:'u',...options};
 const session={phase:'verified'};
 const env={workRef:{current},statusIdentity:{current:{userId:actor}},authIdentity:{current:session},undoLifetime:{auth:session,userId,workspaceId,generation:1,historyIndex:null,sourceEvent:null},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},canDispatchWorkspaceRecovery:()=>true,isSyncPaused:()=>false,navigator:{onLine:true},draftPending:false};
 return Function('env',`with(env){return (${callback});}`)(env);
}
test('actual retained undo reader refuses verified boot with no loaded workspace',()=>{
 assert.equal(reader()(),null);
 assert.equal(reader({actor:undefined,userId:undefined})(),null);
});
test('actual retained undo reader requires an explicit actor and workspace identity',()=>{
 const current={id:undefined,events:[],revision:0,state:{},initial:{}};
 assert.equal(reader({current,actor:null,userId:null})(),null);
 assert.equal(reader({current})(),null);
});
test('actual retained undo reader preserves current loaded canonical evidence',()=>{
 const current={id:'w',events:[],revision:0,state:{sequence:'ACGT'},initial:{sequence:'ACGT'}};
 const result=reader({current,workspaceId:'w'})();
 assert.equal(result.workspaceId,'w');assert.equal(result.userId,'u');
 assert.equal(result.events,current.events);assert.equal(result.state,current.state);
 assert.equal(result.canEdit,true);assert.equal(result.canDispatch,true);
});
