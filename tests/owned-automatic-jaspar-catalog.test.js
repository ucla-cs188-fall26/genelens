import test from 'node:test';
import assert from 'node:assert/strict';
import {automaticPublicationFixture as nativeFixture} from './helpers/owned-automatic-publication-source-fixture.js';
import {automaticOutputZero as zero} from './helpers/owned-automatic-output-source-fixture.js';
import {prepareOwnedOriginalAutomaticFamily} from '../src/owned-original-automatic-family.js';
import {prepareOwnedAutomaticJasparCatalog,readOwnedAutomaticJasparCatalog,AUTOMATIC_JASPAR_CONSTRUCTION_BOUNDS as bounds} from '../src/owned-automatic-jaspar-catalog.js';
import {loadJasparVertebrates,JASPAR_LIBRARY,JASPAR_PINNED_CONSTRUCTION,verifiedJasparCatalog} from '../shared/jaspar-library.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

async function fixture(run){return nativeFixture(async native=>{const family=await prepareOwnedOriginalAutomaticFamily({scope:native.scope,workspaceId:'A'});try{await run({...native,family,prepare:options=>prepareOwnedAutomaticJasparCatalog({family,scope:native.scope,workspaceId:'A',...options})});}finally{family.release();}});}
const cleanup=(root,app,worker)=>{root?.abandon();app?.release();worker?.release();};
async function blocker(f){const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),ledger=f.scope.ledger,ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,rowSlots:policy.evidence.capacity.rowSlots-policy.evidence.structureReserve.rowSlots-ledger.diagnostics().used.rowSlots}});await ticket.ready;return ticket;}
const finish=ticket=>{ticket.release();ticket.finish();};

test('reviewed ORIGINAL parser scientific math remains byte-identical',async()=>{
 const source=(await readFile(new URL('../shared/jaspar-library.js',import.meta.url),'utf8')).replace(/\r\n/g,'\n'),start=source.indexOf('export function parseJaspar('),end=source.indexOf('let cached;');assert.ok(start>=0&&end>start);
 // Reviewed unchanged parser from d5a13d99, before this loader ownership work.
 assert.equal(createHash('sha256').update(source.slice(start,end)).digest('hex'),'62db9ce747f8a0b0915575d8e896dcc0ae137ec42f84f6e79c841e066feb081b');
});

test('genuine owned catalog preserves all 1019 ORIGINAL profiles and normalization without adopting legacy cache',()=>fixture(async f=>{
 const first=loadJasparVertebrates();assert.equal(loadJasparVertebrates(),first);const legacy=await first,globalFreeze=Object.isFrozen(JASPAR_LIBRARY.assemblies),root=await f.prepare();let app=root.claim('app'),worker=root.claim('worker'),owned=root.library;
 try{assert.equal(root.sourceQualified,false);assert.deepEqual(owned,legacy);assert.notEqual(owned,legacy);assert.notEqual(owned.motifs,legacy.motifs);assert.notEqual(owned.motifs[0].pfm.A,legacy.motifs[0].pfm.A);assert.equal(owned.motifs.length,1019);assert.equal(owned.motifs.reduce((sum,model)=>sum+model.width,0),10542);assert.equal(Math.max(...owned.motifs.map(model=>model.width)),33);
 assert.equal(Object.isFrozen(owned),true);assert.equal(Object.isFrozen(owned.motifs[0].profile[0]),true);assert.notEqual(owned.assemblies,JASPAR_LIBRARY.assemblies);assert.equal(Object.isFrozen(JASPAR_LIBRARY.assemblies),globalFreeze,'owned traversal never freezes borrowed legacy metadata');
 for(const [key,value]of Object.entries(root.counts))assert.ok(value<=bounds[key],key+' bounded before parser');assert.equal(readOwnedAutomaticJasparCatalog(root.value,f.scope).library,owned);assert.equal(readOwnedAutomaticJasparCatalog(legacy,f.scope),null);assert.equal(readOwnedAutomaticJasparCatalog({...root.value},f.scope),null);assert.equal(readOwnedAutomaticJasparCatalog(root.value,{...f.scope}),null);assert.equal(root.claim('app'),null);
 }finally{owned=null;cleanup(root,app,worker);app=null;worker=null;}
}));

test('actual blocked body grant precedes ORIGINAL base64/decompression/parser construction',()=>fixture(async f=>{
 // Preload only the immutable public codeasset, never decompressed/parsed data.
 await import('../shared/jaspar-vertebrates-2026-data.js');
 const Native=globalThis.DecompressionStream,decode=globalThis.atob;let decompressions=0,decodes=0,root,pending;globalThis.atob=value=>{decodes++;return decode(value);};globalThis.DecompressionStream=class extends Native{constructor(format){decompressions++;super(format);}};const block=await blocker(f);
 try{pending=f.prepare();pending.catch(()=>{});await new Promise(setImmediate);assert.equal(decodes,0);assert.equal(decompressions,0);assert.ok(f.scope.ledger.diagnostics().waiting>0);finish(block);root=await pending;pending=null;assert.equal(decodes,1);assert.equal(decompressions,1);assert.equal(root.library.motifs.length,JASPAR_PINNED_CONSTRUCTION.count);}
 finally{finish(block);await pending?.then(value=>value.abandon(),()=>{});root?.abandon();globalThis.DecompressionStream=Native;globalThis.atob=decode;}
}));

test('actor/global retirement during real decoder read stays charged until actual read completion',()=>fixture(async f=>{
 const Native=globalThis.DecompressionStream;let open,entered,finished;const gate=new Promise(resolve=>{open=resolve;}),reading=new Promise(resolve=>{entered=resolve;}),closed=new Promise(resolve=>{finished=resolve;});
 globalThis.DecompressionStream=class{constructor(format){const actual=new Native(format);this.writable=actual.writable;this.readable=actual.readable.pipeThrough(new TransformStream({async transform(chunk,controller){entered();await gate;controller.enqueue(chunk);},flush(){finished();}}));}};
 let pending=f.prepare(),settled=false;pending.then(()=>{settled=true;},()=>{settled=true;});
 try{await reading;f.owner.retire();f.governor.dispose();await new Promise(setImmediate);assert.equal(settled,false,'permission loss is not an actual decoder cleanup ACK');assert.ok(f.governor.diagnostics().used.transientBytes>0,'admitted decoder buffers remain reserved through abort');open();await assert.rejects(pending,{name:'AbortError'});pending=null;assert.equal(f.governor.diagnostics().used.transientBytes,0);}
 finally{open();await pending?.then(value=>value.abandon(),()=>{});await closed;await new Promise(setImmediate);globalThis.DecompressionStream=Native;}
}));

test('raw App and Worker catalog aliases remain funded after retirement until their independent ACKs',()=>fixture(async f=>{
 const root=await f.prepare(),app=root.claim('app'),worker=root.claim('worker');let ui=root.library,computation=ui.motifs;const weak=new WeakRef(ui),firstId=computation[0].id;
 try{f.owner.retire();f.governor.dispose();assert.equal(root.isCurrent(),false);assert.equal(root.library,null);assert.equal(readOwnedAutomaticJasparCatalog(root.value,f.scope),null);assert.equal(ui.motifs[0].id,firstId);root.release();assert.ok(f.governor.diagnostics().used.retainedBytes>0);ui=null;app.release();assert.equal(computation[0].id,firstId);assert.ok(f.governor.diagnostics().used.retainedBytes>0);computation=null;worker.release();assert.equal(!!verifiedJasparCatalog(weak.deref()),false,'original UI provenance aliases are cleared before final refund');}
 finally{ui=null;computation=null;cleanup(root,app,worker);}
}));

test('same-length corrupted compressed asset is refused BEFORE decompression and cannot use verified legacy cache',()=>fixture(async f=>{
 const {default:asset}=await import('../shared/jaspar-vertebrates-2026-data.js'),original=asset.gzipBase64,Native=globalThis.DecompressionStream,before={...f.governor.diagnostics().used};let decompressions=0;globalThis.DecompressionStream=class extends Native{constructor(format){decompressions++;super(format);}};
 try{asset.gzipBase64=(original[0]==='A'?'B':'A')+original.slice(1);await assert.rejects(f.prepare(),/compressed checksum mismatch/);assert.equal(decompressions,0);assert.deepEqual(f.governor.diagnostics().used,before);}
 finally{asset.gzipBase64=original;globalThis.DecompressionStream=Native;}
}));

test('unknown family proxy is denied before property access and old cleanup cannot revoke a future catalog',()=>fixture(async f=>{
 let reads=0;const unknown=new Proxy({},{get(){reads++;throw Error('unknown family property');},ownKeys(){reads++;throw Error('unknown family keys');}});await assert.rejects(prepareOwnedAutomaticJasparCatalog({family:unknown,scope:f.scope,workspaceId:'A'}),{name:'AbortError'});assert.equal(reads,0);
 const A=await f.prepare(),a=A.claim('app'),w=A.claim('worker'),B=await f.prepare(),b=B.claim('app'),v=B.claim('worker');
 try{cleanup(A,a,w);a.release();w.release();A.abandon();assert.equal(B.isCurrent(),true);assert.equal(B.library.motifs.length,1019);}
 finally{cleanup(A,a,w);cleanup(B,b,v);}
}));
