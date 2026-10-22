import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {initialState,applyAction} from '../shared/model.js';
import {installWorkspaceMutationRoutes} from '../server/workspace-mutation-routes.js';

function fixture(){
 const initial=applyAction(initialState(),{id:'initial',type:'load',payload:{genome:'hg38',chrom:'chr1',start:0,end:4,sequence:'ACGT',source:'UCSC'}});
 const work={id:'work',owner:'different-owner',initial,state:initial,events:[],revision:0},routes=new Map(),calls=[],order=[];
 const definition={id:'genes',sourceTrack:'genes',assembly:'hg38',kind:'genes',source:'UCSC',compatibility:{state:'available',renderer:'gene'}};
 let regionRelease=null,saveRelease=null;
 const deps={authorize(){},workspace:()=>work,data:value=>structuredClone(value),broadcast:()=>order.push('broadcast'),
  save:async()=>{order.push('save');if(saveRelease)await saveRelease;},
  catalog:async(...args)=>{calls.push(['catalog',...args]);return [definition];},trackData:async(...args)=>{calls.push(['trackData',...args]);return {...definition,features:[],status:'ready'};},
  chromosomes:async(...args)=>{calls.push(['chromosomes',...args]);return [{name:'chr1',size:1000}];},
  region:async(...args)=>{calls.push(['region',...args]);if(regionRelease)await regionRelease;return {...args[0],sequence:'TTTT',source:'UCSC',tracks:[]};}};
 installWorkspaceMutationRoutes({post:(path,...handlers)=>routes.set(path,handlers)},deps);
 const req=Object.assign(new EventEmitter(),{params:{id:'work'},auth:{userId:'canonical-actor',token:'secret-not-forwarded',user:{name:'Actor',color:'#abc'}},query:{principal:'spoof-query',priority:99},headers:{'x-user-id':'spoof-header'}});
 const res=Object.assign(new EventEmitter(),{statusCode:200,status(code){this.statusCode=code;return this;},json(value){this.body=value;order.push('json');return this;}});
 return {work,calls,order,req,res,holdRegion(promise){regionRelease=promise;},holdSave(promise){saveRelease=promise;},issue(type,payload){req.body={revision:work.revision,id:'operation',type,payload};return routes.get('/api/workspaces/:id/events').at(-1)(req,res);}};
}
function demand(value,kind){assert.deepEqual(value,{principal:'account:canonical-actor',kind});assert.equal(JSON.stringify(value).includes('secret'),false);assert.equal(Object.hasOwn(value,'signal'),false,'already-authorized writes do not acquire disconnect cancellation');}

test('actual workspace load and overview validation use canonical actor foreground share',async()=>{
 for(const overview of [false,true]){
  const f=fixture();await f.issue('load',{genome:'hg38',chrom:'chr1',start:0,sequence:overview?'':'AAAA',source:'UCSC',overview,principal:'spoof-payload'});
  assert.equal(f.res.statusCode,200);assert.equal(f.calls.length,1);
  assert.equal(f.calls[0][0],overview?'chromosomes':'region');demand(f.calls[0].at(-1),'foreground');
  assert.equal(f.work.events[0].userId,'canonical-actor');assert.deepEqual(f.order,['save','broadcast','json']);
 }
});

test('both actual track acquisition paths keep catalog and track work background on actor share',async()=>{
 for(const catalogSelection of [false,true]){
  const f=fixture();await f.issue('track',catalogSelection?{catalogSelection:true,catalogId:'genes',assembly:'hg38'}:{id:'genes',kind:'genes'});
  assert.equal(f.res.statusCode,200);assert.deepEqual(f.calls.map(call=>call[0]),['catalog','trackData']);
  assert.equal(f.calls[0].length,4,'catalog receives exact third demand argument');assert.equal(f.calls[1].length,9,'trackData receives exact eighth demand argument');
  for(const call of f.calls)demand(call.at(-1),'background');assert.deepEqual(f.order,['save','broadcast','json']);
 }
});

test('disconnect does not cancel an authorized provider load or bypass its original save barrier',async()=>{
 const f=fixture();let releaseRegion,releaseSave;
 f.holdRegion(new Promise(resolve=>{releaseRegion=resolve;}));f.holdSave(new Promise(resolve=>{releaseSave=resolve;}));
 const pending=f.issue('load',{genome:'hg38',chrom:'chr1',start:0,sequence:'AAAA',source:'UCSC'});
 try{demand(f.calls[0].at(-1),'foreground');f.req.aborted=true;f.req.emit('aborted');f.res.emit('close');releaseRegion();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.res.body,undefined);assert.deepEqual(f.order,['save']);assert.equal(f.work.events.length,1);}
 finally{releaseRegion();releaseSave();await pending;}
 assert.deepEqual(f.order,['save','broadcast','json']);assert.equal(f.work.state.sequence,'TTTT');
});
