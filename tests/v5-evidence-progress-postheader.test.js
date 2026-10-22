import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFile} from 'node:fs/promises';
import {installGenomeReferenceRoutes} from '../server/genome-reference-routes.js';
import {readEvidenceProgress} from '../shared/evidence-progress-wire.js';

// Execute the ACTUAL existing server/index JSON error-boundary body, not an
// invented substitute. This is a controlled route/response test, not HTTP.
const indexSource=await readFile(new URL('../server/index.js',import.meta.url),'utf8'),marker='app.use((err, req, res, next) => {',start=indexSource.indexOf(marker);
assert.ok(start>=0&&start===indexSource.lastIndexOf(marker),'exact unique actual API error boundary');const end=indexSource.indexOf('\n});',start);assert.ok(end>start);const boundarySource=indexSource.slice(start,end+4);
const authority={source:{assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',sample:null,snapshotId:null},chrom:'chr1',start:0,end:16,requestedSourceVersion:null},origin={start:0,end:16,sourceVersion:'v1',fetchedAt:'observed-root'},root={...origin,depth:0,features:[],returnedRows:0,truncated:true,rowProvenance:[]},child={...root,end:8,depth:1,truncated:false};
class ResponseProtocol extends EventEmitter{
 constructor(){super();this.headers={};this.headerCalls=[];this.chunks=[];this.jsonCalls=[];this.endCalls=0;this.destroyCalls=0;this.writeCalls=0;this.headersSent=false;this.destroyed=false;this.writableEnded=false;this.throwWrite=null;}
 setHeader(key,value){this.headerCalls.push([key,value]);if(this.headersSent)throw Error('Second headers after streaming began.');this.headers[key.toLowerCase()]=value;}
 write(value){this.writeCalls++;if(this.throwWrite===this.writeCalls)throw Error('PRIVATE_TRANSPORT_FAILURE');this.headersSent=true;this.chunks.push(Buffer.from(value));return true;}
 end(){this.endCalls++;this.writableEnded=true;this.emit('finish');}
 destroy(){this.destroyCalls++;this.destroyed=true;this.emit('close');}
 status(value){this.statusCode=value;return this;}
 json(value){this.jsonCalls.push(value);if(this.headersSent)throw Error('Second JSON after streaming began.');this.headersSent=true;this.emit('finish');return this;}
}
function fixture(service,{progressive=true,throwWrite=null}={}){
 const routes=new Map(),boundaryCalls=[],logs=[];let boundary,capturedDemand;
 new Function('app','console',boundarySource)({use:value=>boundary=value},{error:(...args)=>logs.push(args)});
 const req=Object.assign(new EventEmitter(),{query:{genome:'hg38',chrom:'chr1',start:'0',end:'16',id:'ncbiRefSeqCurated',kind:'custom',...(progressive?{delivery:'progressive'}:{})},headers:{},path:'/api/track',params:{}}),res=new ResponseProtocol();res.throwWrite=throwWrite;
 installGenomeReferenceRoutes({get:(name,handler)=>routes.set(name,handler)},{trackData:async(...args)=>{capturedDemand=args[7];return service(args[6],capturedDemand,{req,res});}});
 const done=Promise.resolve().then(()=>routes.get('/api/track')(req,res)).catch(error=>{boundaryCalls.push(error);return boundary(error,req,res,()=>{throw Error('Unexpected next(error).');});});
 return {req,res,done,boundaryCalls,logs,demand:()=>capturedDemand};
}
function assertNoSecondProtocol(f){assert.equal(f.boundaryCalls.length,0);assert.deepEqual(f.res.jsonCalls,[]);assert.equal(f.res.headerCalls.length,2);assert.equal(f.req.listenerCount('aborted'),0);assert.equal(f.res.listenerCount('close'),0);}
const response=f=>new Response(Buffer.concat(f.res.chunks),{headers:f.res.headers});

for(const mode of ['provider','observer'])test(`postheader ${mode} failure retains sanitized incomplete instead of JSON or new headers`,async()=>{
 const f=fixture(async options=>{assert.equal(typeof options.onProgress,'function','new opt-in route capability prerequisite');await options.onProgress({authority,page:root});if(mode==='provider')throw Error('PRIVATE_PROVIDER_URL_TOKEN');await options.onProgress({authority,page:{...child,returnedRows:5001,mappingIncomplete:true}});throw Error('Observer rejection must escape before this statement.');});
 await f.done;assertNoSecondProtocol(f);assert.equal(f.res.endCalls,1);assert.equal(f.res.destroyCalls,0);const bytes=Buffer.concat(f.res.chunks);assert.equal(bytes.includes(Buffer.from('PRIVATE_PROVIDER_URL_TOKEN')),false);const result=await readEvidenceProgress(response(f),{expected:authority});assert.equal(result.status,'incomplete');assert.deepEqual(result.snapshot.features,[]);assert.equal(result.snapshot.completeness.complete,false);assert.equal(f.res.chunks.length,2);
});

for(const mode of ['close','abort'])test(`postheader ${mode} never fabricates terminal EOF or writes JSON`,async()=>{
 const f=fixture(async(options,demand,{req,res})=>{assert.equal(typeof options.onProgress,'function','new opt-in route capability prerequisite');await options.onProgress({authority,page:root});if(mode==='close')res.destroy();else{req.aborted=true;req.emit('aborted');}assert.equal(demand.signal.aborted,true);throw new DOMException('Controlled current response retired.','AbortError');});
 await f.done;assertNoSecondProtocol(f);assert.equal(f.res.endCalls,0);assert.equal(f.res.destroyCalls,1);assert.equal(f.res.chunks.length,1);assert.equal(f.demand().signal.aborted,true);const frames=Buffer.concat(f.res.chunks).toString().trim().split('\n').map(line=>JSON.parse(line));assert.deepEqual(frames.map(frame=>frame.type),['page']);
});

test('postheader transport failure destroys only owned response without incomplete, EOF, JSON or second headers',async()=>{
 const f=fixture(async options=>{assert.equal(typeof options.onProgress,'function','new opt-in route capability prerequisite');await options.onProgress({authority,page:root});await options.onProgress({authority,page:child});throw Error('Failed writable must reject its observer.');},{throwWrite:2});
 await f.done;assertNoSecondProtocol(f);assert.equal(f.res.writeCalls,2);assert.equal(f.res.chunks.length,1);assert.equal(f.res.destroyCalls,1);assert.equal(f.res.endCalls,0);assert.equal(Buffer.concat(f.res.chunks).includes(Buffer.from('PRIVATE_TRANSPORT_FAILURE')),false);
});

test('ordinary JSON service error still invokes exact existing error boundary once, without stream protocol',async()=>{
 const error=Object.assign(Error('CONTROLLED_JSON_SOURCE_ERROR'),{status:502}),f=fixture(async options=>{assert.deepEqual(options,{hubUrl:undefined});throw error;},{progressive:false});await f.done;assert.deepEqual(f.boundaryCalls,[error]);assert.deepEqual(f.logs,[['/api/track',error.message]]);assert.equal(f.res.statusCode,502);assert.deepEqual(f.res.jsonCalls,[{error:error.message}]);assert.equal(f.res.chunks.length,0);assert.equal(f.res.headerCalls.length,0);assert.equal(f.res.destroyCalls,0);assert.equal(f.res.endCalls,0);assert.equal(f.req.listenerCount('aborted'),0);assert.equal(f.res.listenerCount('close'),0);
});
