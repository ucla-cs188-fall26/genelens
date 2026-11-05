import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parse} from '@babel/parser';
import {installGenomeReferenceRoutes} from '../server/genome-reference-routes.js';
import {createWorkspaceRequestAccess} from '../server/workspace-request-access.js';
import {createProviderStartBroker} from '../server/provider-start-broker.js';
import {completeEvidence} from '../server/evidence-completion.js';
import {referenceSequenceCatalog} from '../shared/reference-sequences.js';
import {normalizeEvidence,recordFingerprint,trackCompatibility} from '../shared/evidence.js';
import {readEvidenceProgress} from '../shared/evidence-progress-wire.js';
const source=await readFile(new URL('../server/genome.js',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module'});
function declaration(name){const nodes=ast.program.body.map(node=>node.type==='ExportNamedDeclaration'?node.declaration:node).filter(node=>node?.id?.name===name||node?.declarations?.some(item=>item.id.name===name));assert.equal(nodes.length,1,name);return source.slice(nodes[0].start,nodes[0].end);}
// Missing new classifier is irrelevant to the original source baseline; it is
// loaded from the real production module once present, never stubbed on successor.
let dependency;try{dependency=await import('../server/dependency-read-context.js');}catch(error){if(error.code!=='ERR_MODULE_NOT_FOUND')throw error;}
async function fixture(run,{type='bed',cap=true}={}){
 const token='a'.repeat(64),db={users:{viewer:{id:'viewer'}},sessions:{[token]:{userId:'viewer',expires:Date.now()+100000}},workspaces:{work:{id:'work',owner:'someone-else',members:['viewer'],roles:{viewer:'viewer'},state:{genome:'custom',chrom:'private-working-DNA',start:50,sequence:'ACTG'}}}},access=createWorkspaceRequestAccess({getDatabase:()=>db}),routes=new Map(),starts=[],calls=[];
 let now=0,onProvider=null;const pending=new Map();let serial=0;const broker=createProviderStartBroker({now:()=>now,setTimer:(fn,delay)=>{const id=++serial;pending.set(id,true);queueMicrotask(()=>{if(pending.delete(id)){now+=delay;fn();}});return id;},clearTimer:id=>pending.delete(id)});
 const ucsc=async(endpoint,params,_unused,demand={})=>{const key=createHash('sha256').update(endpoint+JSON.stringify(params)).digest('hex'),lease=broker.acquire({key,principal:demand.principal??'anonymous',kind:demand.kind??'background',signal:demand.signal,...(demand.isCurrent?{isCurrent:demand.isCurrent}:{})},async context=>{const permit=await context.startAttempt();try{starts.push({endpoint,params:{...params},kind:permit.kind});onProvider?.(endpoint);if(endpoint==='list/chromosomes')return {chromosomes:{chr1:1000}};if(endpoint==='list/tracks')return {hg38:{providerTrack:{shortLabel:'Actual catalog definition',longLabel:'SIMULATED upstream IO only',type}}};if(endpoint==='getData/sequence')return {dna:'N'.repeat(params.end-params.start)};assert.equal(endpoint,'getData/track');return {dataTime:'v1',providerTrack:[{chromStart:1,chromEnd:3,name:'Exact actual normalized row',strand:'-'}],...(cap&&params.end-params.start>1?{maxItemsLimit:true}:{})};}finally{permit.release();}});try{return await lease.ready;}finally{lease.release();}};
 const names=['organisms','genomeId','hubSource','chromosomes','catalog','rows','normalizedTrackRecords','immutableTrackProgress','trackData','region'];
 const producer=Function('ucsc','completeEvidence','referenceSequenceCatalog','normalizeEvidence','recordFingerprint','trackCompatibility','sha256','retrievalTimes','selectCoreEvidence','hasDependencyReadContext','const localSequence=async()=>null;\n'+names.map(declaration).join('\n')+';return {trackData,region};')(ucsc,completeEvidence,referenceSequenceCatalog,normalizeEvidence,recordFingerprint,trackCompatibility,value=>createHash('sha256').update(JSON.stringify(value)).digest('hex'),new WeakMap(),()=>[],dependency?.hasDependencyReadContext??(()=>false));
 const readDependencyWorkspace=(req,identity,id)=>access.workspace({...req,method:'GET',params:{...req.params,id},auth:identity});
 installGenomeReferenceRoutes({get:(path,handler)=>routes.set(path,handler)},{...producer,session:access.session,readDependencyWorkspace});
 async function invoke(query={},path='/api/track',cookie='biolens='+token){const req=Object.assign(new EventEmitter(),{method:'GET',path,headers:{cookie},params:{},query:{genome:'hg38',chrom:'chr1',start:'0',end:'16',id:'providerTrack',kind:'signal',...query}}),res=Object.assign(new EventEmitter(),{writes:[],chunks:[],headers:{},setHeader(name,value){this.headers[name]=value;},write(value){this.headersSent=true;this.chunks.push(Buffer.from(value));return true;},end(){this.writableEnded=true;this.emit('finish');},destroy(){this.destroyed=true;this.emit('close');},json(value){this.writes.push(value);this.emit('finish');}});calls.push(req);await routes.get(path)(req,res);assert.equal(req.listenerCount('aborted'),0);assert.equal(res.listenerCount('close'),0);return query.delivery==='progressive'?res:res.writes[0];}
 try{await run({invoke,producer,starts,calls,db,token,broker,set onProvider(value){onProvider=value;}});}finally{broker.dispose();for(let i=0;i<20;i++)await Promise.resolve();assert.equal(broker.stats().active,0);assert.equal(broker.stats().subscribers,0);pending.clear();}
}
test('actual viewer public-reference context promotes only canonical selected root and leaves all seven completion requests lower',()=>fixture(async f=>{
 const ordinary=await f.invoke(),before=f.starts.length,selected=await f.invoke({context:'selected-evidence',workspaceId:'work'});assert.deepEqual(selected,ordinary);const tracks=f.starts.slice(before).filter(row=>row.endpoint==='getData/track');assert.equal(tracks.length,7);assert.equal(tracks[0].kind,'structure');assert.ok(tracks.slice(1).every(row=>row.kind==='completion'));assert.equal(f.db.workspaces.work.state.genome,'custom');assert.ok(f.starts.slice(0,before).filter(row=>row.endpoint==='getData/track')[0].kind==='evidence');
}));
test('actual canonical access rejects missing session and foreign workspace before provider work; ordinary read remains public',()=>fixture(async f=>{
 await assert.rejects(f.invoke({context:'selected-evidence',workspaceId:'work'},'/api/track',''),error=>error.status===401);await assert.rejects(f.invoke({context:'selected-evidence',workspaceId:'foreign'}),error=>error.status===404);assert.equal(f.starts.length,0);const value=await f.invoke({},'/api/track','');assert.equal(value.source,'UCSC');
}));
test('finite context route purpose and bounded workspace identifiers reject spoof inputs without provider work',()=>fixture(async f=>{
 for(const query of [{context:'priority:0',workspaceId:'work'},{context:['selected-evidence'],workspaceId:'work'},{context:'selected-evidence',workspaceId:'x'.repeat(129)},{context:'selected-evidence',workspaceId:'work',priority:'0'},{context:'selected-evidence',workspaceId:'work',actor:'viewer'},{context:'transcript-tool',workspaceId:'work'}])await assert.rejects(f.invoke(query),error=>error.status===400);
 for(const query of [{context:'transcript-tool',workspaceId:'work',purpose:'motif-halo',tracks:'false'},{context:'selected-evidence',workspaceId:'work',purpose:'transcript-flank',tracks:'false'},{context:'transcript-tool',workspaceId:'work',purpose:'transcript-flank',tracks:'true'}])await assert.rejects(f.invoke(query,'/api/region'),error=>error.status===400);assert.equal(f.starts.length,0);
}));
test('actual transcript-tool exact reference read becomes P2 but ordinary flanks and halos remain background',()=>fixture(async f=>{
 const query={purpose:'transcript-flank',tracks:'false'},ordinary=await f.invoke(query,'/api/region'),selected=await f.invoke({...query,context:'transcript-tool',workspaceId:'work'},'/api/region');assert.equal(selected.sequence,ordinary.sequence);assert.deepEqual(selected.tracks,[]);assert.deepEqual(f.starts.filter(row=>row.endpoint==='getData/sequence').map(row=>row.kind),['background','structure']);assert.equal(f.db.workspaces.work.state.chrom,'private-working-DNA');
}));
test('actual canonical source rejects wrong catalog adapter and out-of-bounds contextual locus before source data fetch',()=>fixture(async f=>{
 await assert.rejects(f.invoke({context:'selected-evidence',workspaceId:'work',id:'missing'}));await assert.rejects(f.invoke({context:'selected-evidence',workspaceId:'work',start:'999',end:'1001'}),error=>error.status===416);assert.equal(f.starts.filter(row=>row.endpoint==='getData/track').length,0);
}));
test('contextual unsupported adapter refuses promotion while ordinary declaration retains unsupported state',()=>fixture(async f=>{
 assert.equal((await f.invoke()).status,'unsupported');await assert.rejects(f.invoke({context:'selected-evidence',workspaceId:'work'}),error=>error.status===422);assert.equal(f.starts.filter(row=>row.endpoint==='getData/track').length,0);
},{type:'chain'}));
test('canonical workspace membership revoked during catalog read cannot start queued contextual source data',()=>fixture(async f=>{
 f.onProvider=endpoint=>{if(endpoint==='list/tracks')f.db.workspaces.work.members=[];};await assert.rejects(f.invoke({context:'selected-evidence',workspaceId:'work'}),error=>error.name==='AbortError'||error.status===404);assert.equal(f.starts.filter(row=>row.endpoint==='getData/track').length,0);
}));

test('actual progressive context propagates private root promotion through writer and strict incomplete decoder unchanged',()=>fixture(async f=>{
 const response=await f.invoke({context:'selected-evidence',workspaceId:'work',delivery:'progressive'}),bytes=Buffer.concat(response.chunks),frames=bytes.toString('utf8').trim().split('\n').map(JSON.parse);assert.equal(response.writes.length,0);assert.equal(response.writableEnded,true);const {source,chrom,start,end,requestedSourceVersion}=frames[0],decoded=await readEvidenceProgress(new Response(bytes,{headers:response.headers}),{expected:{source,chrom,start,end,requestedSourceVersion}});assert.equal(decoded.status,'incomplete');assert.equal(decoded.snapshot.features.length,1);const kinds=f.starts.filter(row=>row.endpoint==='getData/track').map(row=>row.kind);assert.equal(kinds.length,7);assert.equal(kinds[0],'structure');assert.ok(kinds.slice(1).every(kind=>kind==='completion'));
}));

test('plain in-process context marker and client kind cannot forge the private producer override',()=>fixture(async f=>{
 await f.producer.trackData('hg38','chr1',0,16,'providerTrack','genes',{}, {principal:'account:canonical',kind:'background',context:'selected-evidence'});assert.equal(f.starts.find(row=>row.endpoint==='getData/track').kind,'evidence');
}));
