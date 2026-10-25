import test from 'node:test';
import assert from 'node:assert/strict';
import {applyAction,initialState} from '../shared/model.js';
import {createWorkspaceDraftCommands} from '../src/workspace-editor-controller.js';

function fixture(){
 const initial=initialState(),load={id:'load-A',userId:'actor',type:'load',revision:1,payload:{genome:'custom',chrom:'local',source:'SIMULATED',start:1000,sequence:'AACCGGTTAACC'}},state=applyAction(initial,load),original={id:'A',owner:'actor',roles:{actor:'owner'},initial,state,revision:1,events:[load]},workRef={current:original},issued=[],notices=[],failures=[];
 function canonical(event){const current=workRef.current,next={...event,revision:current.revision+1};workRef.current={...current,state:applyAction(current.state,next),events:[...current.events,next],revision:next.revision};return next;}
 const action=async(type,payload,allowHistorical,navigationGeneration,operationId)=>{issued.push({type,payload});return canonical({id:operationId,userId:'actor',type,payload});};
 assert.equal(state.start,1000);assert.equal(state.sequence.length,12);
 const commands=()=>createWorkspaceDraftCommands({state:workRef.current.state,work:workRef.current,user:{id:'actor'},workRef,recoveryRetry:{current:null},range:{start:0,end:1},editSequence:'T',strand:'+',readEditEvidence:identity=>identity.workspaceId==='A'&&identity.userId==='actor'?workRef.current:null,action,setNotice:message=>notices.push(message),fail:message=>failures.push(message)});
 const disjoint=()=>canonical({id:'disjoint-A',userId:'actor',type:'selection',payload:{kind:'interval-set',intervals:[{start:2,end:4},{start:7,end:9}],strand:'+',name:'Explicit disjoint target'}});
 return {workRef,issued,notices,failures,commands,disjoint};
}

test('current contiguous advanced producer retains its original exact edit payload and canonical effect',async()=>{
 const f=fixture();await f.commands().applyEdit('replace');assert.deepEqual(f.issued,[{type:'edit',payload:{start:0,end:1,sequence:'T'}}]);assert.equal(f.workRef.current.state.sequence,'TACCGGTTAACC');assert.deepEqual(f.failures,[]);
});
test('fresh advanced producer refuses a canonical disjoint target with the existing explanation',async()=>{
 const f=fixture();f.disjoint();await f.commands().applyEdit('replace');assert.deepEqual(f.issued,[]);assert.equal(f.workRef.current.state.sequence,'AACCGGTTAACC');assert.deepEqual(f.failures,['Choose one contiguous interval before editing DNA.']);
});
test('retained advanced Apply cannot edit an old contiguous range after a canonical disjoint target',async()=>{
 const f=fixture(),old=f.commands();f.disjoint();assert.equal(f.workRef.current.state.selection.kind,'interval-set');assert.equal(f.workRef.current.revision,2);
 await old.applyEdit('replace');assert.deepEqual({issued:f.issued,DNA:f.workRef.current.state.sequence},{issued:[],DNA:'AACCGGTTAACC'},'original advanced callback must recheck the actual selected target before issue');
});
