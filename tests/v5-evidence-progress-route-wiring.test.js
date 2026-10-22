import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {installGenomeReferenceRoutes} from '../server/genome-reference-routes.js';
import {readEvidenceProgress} from '../shared/evidence-progress-wire.js';
// Explicit dependency-boundary route wiring ONLY. Actual producer/access
// authority is covered separately in evidence-progress-route-producer tests.
const authority={source:{assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',sample:null,snapshotId:null},chrom:'chr1',start:0,end:16,requestedSourceVersion:null},origin={start:0,end:16,sourceVersion:'v1',fetchedAt:'observed-root'},page={...origin,depth:0,features:[],returnedRows:0,truncated:false,rowProvenance:[]},terminal={id:'ncbiRefSeqCurated',features:[],status:'empty',truncated:false,sourceVersion:'v1',sourceVersions:['v1'],versionStatus:'consistent',retrievals:[origin],completeness:{complete:true,returned:0}};
class ResponseProtocol extends EventEmitter{constructor(){super();this.headers={};this.chunks=[];this.ends=0;}setHeader(key,value){this.headers[key.toLowerCase()]=value;}write(value){this.chunks.push(Buffer.from(value));return true;}end(){this.ends++;this.emit('finish');}bytes(){return Buffer.concat(this.chunks);}}
test('actual opt-in track route streams through same canonical session/background demand; ordinary JSON unchanged',async()=>{
 const routes=new Map(),calls=[];installGenomeReferenceRoutes({get:(path,handler)=>routes.set(path,handler)},{session:()=>({userId:'verified-account'}),trackData:async(...args)=>{calls.push(args);const opts=args[6];if(opts.onProgress)await opts.onProgress({authority,page});return terminal;}});
 function invoke(delivery){const req=Object.assign(new EventEmitter(),{query:{genome:'hg38',chrom:'chr1',start:'0',end:'16',id:'ncbiRefSeqCurated',kind:'custom',...(delivery===undefined?{}:{delivery}),principal:'spoof',priority:'0'},params:{}}),res=new ResponseProtocol();res.json=value=>{res.jsonValue=value;res.emit('finish');};return {req,res,done:routes.get('/api/track')(req,res)};}
 const normal=invoke();await normal.done;assert.deepEqual(normal.res.jsonValue,terminal);assert.equal(normal.res.chunks.length,0);assert.deepEqual(calls[0][6],{hubUrl:undefined});
 const stream=invoke('progressive');await stream.done;assert.equal(typeof calls[1][6].onProgress,'function');assert.equal(calls[1][7].principal,'account:verified-account');assert.equal(calls[1][7].kind,'background');assert.ok(calls[1][7].signal instanceof AbortSignal);assert.equal(stream.res.jsonValue,undefined);assert.equal((await readEvidenceProgress(new Response(stream.res.bytes(),{headers:stream.res.headers}),{expected:authority})).status,'complete');
 const invalid=invoke('numeric-priority');await assert.rejects(invalid.done,error=>error.status===400);assert.equal(calls.length,2);
});
