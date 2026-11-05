import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {installGenomeReferenceRoutes} from '../server/genome-reference-routes.js';

const paths=['/api/genome/:genome/chromosomes','/api/demo','/api/genome/:genome/chromosome-overview','/api/genome/:genome/tracks','/api/genome/:genome/schema','/api/genome/:genome/search','/api/region','/api/track'];
function fixture(){
  const routes=[],calls=[],responses=[],demands=[],responseHeaders=[];
  // Keep the complete original service-argument assertions below. Provider
  // ownership is a new separate final parameter, not a request-query authority.
  const services=Object.fromEntries(['chromosomes','demonstration','chromosomeOverview','catalog','trackSchema','search','region','trackData'].map(name=>[name,async(...args)=>{if(args.at(-1)?.signal instanceof AbortSignal)demands.push([name,args.pop()]);calls.push([name,...args]);return {service:name};}]));
  installGenomeReferenceRoutes({get:(...args)=>routes.push(args)},services);
  const invoke=(index,query={},params={genome:'hg38'})=>{
    const headers=new Map(),res={json:value=>responses.push(value),set(key,value){headers.set(key,value);return this;},get:key=>headers.get(key),type(){return this;},send:text=>responses.push(JSON.parse(text))};
    responseHeaders.push(headers);return routes[index][1]({query,params},res);
  };
  return {routes,calls,responses,demands,responseHeaders,invoke};
}

test('genome reference registration preserves eight public GET routes and exact order',()=>{
  const f=fixture();assert.deepEqual(f.routes.map(([path])=>path),paths);
  assert.ok(f.routes.every(route=>route.length===2&&typeof route[1]==='function'));
});

test('actual genome handlers forward declared service arguments and original results',async()=>{
  const f=fixture(),query={chrom:'chr11',hubUrl:'https://example.org/hub.txt',id:'signal',q:'HBB'};
  for(let index=0;index<6;index++)await f.invoke(index,query);
  assert.deepEqual(f.calls,[['chromosomes','hg38'],['demonstration'],['chromosomeOverview','hg38','chr11'],['catalog','hg38',{hubUrl:query.hubUrl}],['trackSchema','hg38','signal',{hubUrl:query.hubUrl}],['search','hg38','HBB']]);
  assert.deepEqual(f.responses,f.calls.map(([name])=>({service:name})));
  assert.equal(f.responseHeaders[2].get('X-BioLens-Overview-Shape'),JSON.stringify({bytes:32,objects:1,arrays:0,scalars:1,stringUnits:25,totalOwnKeys:1,totalOwnKeyUnits:7,maxOwnStringKeys:1,maxOwnKeyUnits:7,maxDepth:1}));
  assert.deepEqual(f.demands.map(([name,demand])=>[name,demand.principal,demand.kind]),[['chromosomes','anonymous','background'],['chromosomeOverview','anonymous','background'],['catalog','anonymous','background'],['trackSchema','anonymous','background'],['search','anonymous','background']]);
});

test('region route retains all query fields and original literal false tracks policy',async()=>{
  for(const value of [undefined,'false','true','0',false]){
    const f=fixture(),query={genome:'hg38',chrom:'chr11',start:'0',end:'4',tracks:value,extra:'retained'};
    await f.invoke(6,query);
    assert.deepEqual(f.calls,[['region',{...query,tracks:value!=='false'}]]);
    assert.equal(query.tracks,value,'request query is not mutated');
  }
});

test('track handler preserves safe numeric coordinate validation before provider access',async()=>{
  for(const [start,end] of [[-1,5],[0,5000000001],[1.5,20],[20,20],['bad',20],[0,Infinity],[0,Number.MAX_SAFE_INTEGER]]){
    const f=fixture();await assert.rejects(f.invoke(7,{start,end}),error=>error.status===400&&error.message==='Track coordinates must be safe integers with 0 <= start < end <= 5,000,000,000.');
    assert.equal(f.calls.length,0);assert.equal(f.responses.length,0);
  }
  const f=fixture();await f.invoke(7,{genome:'hg38',chrom:'chr11',start:'0',end:'5000000000',id:'source',kind:'signal',hubUrl:'https://example.org/hub.txt'});
  assert.deepEqual(f.calls,[['trackData','hg38','chr11',0,5000000000,'source','signal',{hubUrl:'https://example.org/hub.txt'}]]);
});

test('service rejection reaches the existing Express error boundary without fake success',async()=>{
  const failure=Object.assign(Error('provider unavailable'),{status:502}),routes=[];
  installGenomeReferenceRoutes({get:(...args)=>routes.push(args)},{chromosomes:async()=>{throw failure;}});
  let writes=0;await assert.rejects(routes[0][1]({params:{genome:'hg38'}},{json:()=>writes++}),error=>error===failure);
  assert.equal(writes,0);
});

test('bootstrap invokes reference registration once at original route position',async()=>{
  const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8');
  const call='installGenomeReferenceRoutes(app, {chromosomes, demonstration, chromosomeOverview, catalog, trackSchema, search, region, trackData, session,readDependencyWorkspace});';
  const position=source.indexOf(call);assert.ok(position>=0);assert.equal(source.indexOf(call,position+1),-1);
  assert.match(source,/const readDependencyWorkspace=\(req,identity,id\)=>workspace\(\{\.\.\.req,method:'GET',params:\{\.\.\.req.params,id\},auth:identity\}\);/);
  const preceding=source.lastIndexOf('installModelRoutes(app,',position),following=source.indexOf('installDesignToolRoutes(app,',position);
  assert.ok(preceding>=0&&following>position);
  assert.match(source.slice(preceding,position),/checkpointDirectory/);
  assert.match(await readFile(new URL('../server/model-routes.js',import.meta.url),'utf8'),/checkpointDirectory\(w.id, model.id\)/);
  assert.doesNotMatch(source,/app\.get\("\/api\/genome\/:genome\//);
});

test('chromosome overviews may be kept by the browser but are always revalidated',async()=>{
  const f=fixture();await f.invoke(2,{chrom:'chr1'});
  assert.equal(f.responseHeaders[0].get('Cache-Control'),'private, no-cache');
  for(const index of [0,6]){const g=fixture();await g.invoke(index,{chrom:'chr1',start:'0',end:'10'});assert.equal(g.responseHeaders[0].get('Cache-Control'),undefined,'other reference routes keep the global no-store');}
});

test('catalog context view keeps available gene sources and the default conservation track; both views revalidate by ETag',async()=>{
  const routes=[],responses=[],headers=new Map();
  const tracks=[{id:'g1',compatibility:{state:'available',renderer:'gene'}},{id:'s1',compatibility:{state:'available',renderer:'signal'}},{id:'g2',compatibility:{state:'unsupported',renderer:'gene'}},{id:'g3',compatibility:{state:'available',renderer:'gene'}},{id:'phastCons100way',compatibility:{state:'available',renderer:'signal'}}];
  installGenomeReferenceRoutes({get:(...args)=>routes.push(args)},{chromosomes(){},demonstration(){},chromosomeOverview(){},catalog:async()=>tracks,trackSchema(){},search(){},region(){},trackData(){}});
  const handler=routes.find(([path])=>path==='/api/genome/:genome/tracks')[1],res={json:value=>responses.push(value),set(key,value){headers.set(key,value);return this;},get:key=>headers.get(key)};
  await handler({query:{view:'context'},params:{genome:'hg38'}},res);await handler({query:{},params:{genome:'hg38'}},res);
  assert.deepEqual(responses[0].map(track=>track.id),['g1','g3','phastCons100way']);assert.equal(responses[1],tracks);assert.equal(headers.get('Cache-Control'),'private, no-cache');
  await assert.rejects(handler({query:{view:'everything'},params:{genome:'hg38'}},res),{status:400});
});
