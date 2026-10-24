import test from 'node:test';
import assert from 'node:assert/strict';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
const Mi=1024*1024,zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},source={provider:'UCSC',assembly:'hg38',hubUrl:null,version:null};
const policy={capacity:{readers:3,transientBytes:192*Mi,retainedBytes:128*Mi,rowSlots:65536,keySlots:16*Mi},foregroundReserve:{readers:1,transientBytes:64*Mi,retainedBytes:36*Mi,rowSlots:16384,keySlots:4*Mi},nativeReservation:{readers:1,transientBytes:64*Mi,retainedBytes:2*Mi,rowSlots:8192,keySlots:4*Mi},storeReservation:{...zero,retainedBytes:32*Mi,rowSlots:8192},
 priorityByPurpose:{'visible-sequence':'foreground','motif-halo':'evidence','transcript-flank':'evidence',prefetch:'evidence'},serverClassByPurpose:{'visible-sequence':'foreground','motif-halo':'background','transcript-flank':'background',prefetch:'prefetch'}};
const flush=async()=>{for(let i=0;i<80;i++)await Promise.resolve();};
function fixture(overrides={}){
 let current=true;const sessionToken={},governor=overrides.governor??createEvidenceResourceGovernor({capacity:overrides.capacity??policy.capacity,foregroundReserve:overrides.foregroundReserve??policy.foregroundReserve}),ledger=createGovernedEvidenceResourceLedger({governor,actorId:'actor',sessionToken,isCurrent:()=>current,capacity:policy.capacity,foregroundReserve:policy.foregroundReserve}),runs=[],leases=[];
 const blocker=overrides.blockEnvelope?ledger.request({key:'owned-store-envelope-blocker',subscriber:{},priority:'foreground',reservation:{...zero,retainedBytes:128*Mi}}):null;
 const store=createReferenceSequenceStore({actorId:'actor',sessionToken,isCurrent:()=>current,resources:{ledger,nativeReservation:policy.nativeReservation,storeReservation:policy.storeReservation,priorityByPurpose:policy.priorityByPurpose,serverClassByPurpose:policy.serverClassByPurpose},request:options=>new Promise((resolve,reject)=>{
  const make=(sequence='N'.repeat(options.end-options.start),patch={})=>Object.freeze({genome:options.source.assembly,chrom:options.chrom,start:options.start,end:options.end,sequence,source:'UCSC',tracks:Object.freeze([]),warnings:Object.freeze([]),fetchedAt:'2026-10-23T00:00:00Z',...patch});
  const run={options,resolveLate:resolve,stage:async(sequence,patch)=>{const value=make(sequence,patch),bytes=new TextEncoder().encode(JSON.stringify(value)).byteLength;await options.onValidatedResult?.(value,Object.freeze({frameBytes:bytes,rows:0,bases:value.sequence.length}));return value;},complete:async(sequence,patch)=>{try{const value=await run.stage(sequence,patch);run.cleanup();resolve(value);}catch(error){run.cleanup();reject(error);throw error;}},finishStaged:value=>{run.cleanup();resolve(value);},cleanup:()=>options.onReaderCleanup?.({status:'confirmed',reason:'controlled-cancel'})};runs.push(run);
  options.signal.addEventListener('abort',()=>reject(new DOMException('Controlled native reference demand retired.','AbortError')),{once:true});
 })});
 const acquire=(id,purpose='visible-sequence',patch={})=>{const lease=store.acquire({source,chrom:'chr1',start:0,end:16,consumerId:id,generation:{},purpose,...patch});leases.push(lease);return lease;};
 const close=async()=>{for(const lease of leases)lease.release();store.dispose();blocker?.release();blocker?.finish();for(const run of runs)run.cleanup();await flush();assert.equal(store.stats().pending,0);assert.equal(store.stats().consumers,0);assert.equal(store.stats().reservedSnapshotBytes,0);ledger.dispose();if(!overrides.governor){governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);}};
 return {governor,ledger,store,runs,acquire,close,blocker,retire(){current=false;store.dispose();}};
}

test('actual replacement task cannot reset its still-draining old native delivery quota',async()=>{
 const f=fixture({capacity:{...policy.capacity,readers:1},foregroundReserve:{...policy.foregroundReserve,readers:0}});try{const old=f.acquire('old');await flush();assert.equal(f.runs.length,1);old.release();await old.ready;f.acquire('new');await flush();assert.equal(f.runs.length,1,'second native must wait for old captured cleanup, not Promise rejection');assert.equal(f.governor.diagnostics().used.readers,1);f.runs[0].cleanup();await flush();assert.equal(f.runs.length,2);}finally{await f.close();}
});

test('already-dispatched P5 to P4 to P1 needs separately accounted actual deliveries for all three finite server classes',async()=>{
 const f=fixture();try{f.acquire('prefetch','prefetch');await flush();assert.equal(f.runs.length,1);f.acquire('analysis','motif-halo');await flush();assert.equal(f.runs.length,2,'mutating old prefetch purpose cannot upgrade already-dispatched server demand');f.acquire('visible');await flush();assert.equal(f.runs.length,3);assert.deepEqual(f.runs.map(x=>x.options.purpose),['prefetch','motif-halo','visible-sequence']);assert.equal(f.governor.diagnostics().used.readers,3);assert.equal(f.governor.diagnostics().used.transientBytes,192*Mi);}finally{await f.close();}
});

test('last visible release retires only its foreground delivery and never refunds its held native cleanup early',async()=>{
 const f=fixture();try{f.acquire('prefetch','prefetch');await flush();f.acquire('background','transcript-flank');await flush();const visible=f.acquire('visible');await flush();assert.equal(f.runs.length,3);const fg=f.runs.find(x=>x.options.purpose==='visible-sequence');visible.release();await visible.ready;assert.equal(fg.options.signal.aborted,true);assert.ok(f.runs.filter(x=>x!==fg).every(x=>!x.options.signal.aborted));assert.equal(f.governor.diagnostics().used.readers,3);fg.cleanup();await flush();assert.equal(f.governor.diagnostics().used.readers,2);}finally{await f.close();}
});

test('same server-class aliases keep one native and one fixed store envelope with original snapshot formula',async()=>{
 const f=fixture();try{const a=f.acquire('motif','motif-halo'),b=f.acquire('flank','transcript-flank');await flush();assert.equal(f.runs.length,1);assert.equal(f.governor.diagnostics().used.readers,1);assert.equal(f.store.stats().reservedSnapshotBytes,2*(4*16+16384*(64+16)));a.release();assert.equal(f.runs[0].options.signal.aborted,false);await f.runs[0].complete();assert.equal((await b.ready).sequence,'N'.repeat(16));assert.equal(f.store.stats().entries,1);assert.equal(f.governor.diagnostics().used.readers,0);assert.ok(f.governor.diagnostics().used.retainedBytes>=32*Mi);}finally{await f.close();}
});

test('first valid current delivery adopts exactly one canonical chunk and satisfies all classes before duplicate cleanup',async()=>{
 const f=fixture();try{const a=f.acquire('prefetch','prefetch');await flush();const b=f.acquire('analysis','motif-halo');await flush();const c=f.acquire('visible');await flush();assert.equal(f.runs.length,3);await f.runs[1].complete();const values=await Promise.all([a.ready,b.ready,c.ready]);assert.ok(values.every(x=>x.status==='ready'&&x.sequence==='N'.repeat(16)));assert.equal(f.store.stats().entries,1);assert.equal(f.governor.diagnostics().used.readers,2,'other two bodies remain charged until actual cleanup');assert.ok(f.runs[0].options.signal.aborted);assert.ok(f.runs[2].options.signal.aborted);f.runs[0].cleanup();f.runs[2].cleanup();await flush();assert.equal(f.governor.diagnostics().used.readers,0);assert.equal(f.store.stats().entries,1);}finally{await f.close();}
});

test('explicit resource refusal is not a provider failure or a fabricated completed empty snapshot',async()=>{
 const f=fixture({capacity:{...policy.capacity,transientBytes:32*Mi},foregroundReserve:{...policy.foregroundReserve,transientBytes:0}});try{const lease=f.acquire('visible');await flush();assert.equal(f.runs.length,0,'oversized native reservation refuses before request callback');const value=await lease.ready;assert.equal(value.resourceState?.status,'refused');assert.equal(value.status,'unloaded');assert.equal(value.error,undefined);assert.equal(value.sequence,undefined);assert.equal(value.missing.length,1);}finally{await f.close();}
});

test('last waiting consumer releases intent without ever starting native delivery',async()=>{
 const f=fixture();let blocker;try{blocker=f.ledger.request({key:'held-native-slots',subscriber:{},priority:'foreground',reservation:{...policy.nativeReservation,readers:3,transientBytes:192*Mi}});await blocker.ready;const lease=f.acquire('visible');await flush();assert.equal(f.runs.length,0);assert.equal(lease.snapshot().resourceState?.status,'waiting');lease.release();await lease.ready;blocker.release();blocker.finish();await flush();assert.equal(f.runs.length,0);}finally{blocker?.release();blocker?.finish();await f.close();}
});

test('held envelope prevents native/body publication and preserves original source-query snapshot reserve',async()=>{
 const f=fixture({blockEnvelope:true});try{const lease=f.acquire('visible');await flush();assert.equal(f.runs.length,0);const snapshot=lease.snapshot();assert.equal(snapshot.status,'unloaded');assert.equal(snapshot.resourceState?.kind,'store');assert.equal(snapshot.resourceState?.status,'waiting');assert.equal(snapshot.sequence,undefined);assert.equal(f.store.stats().entries,0);assert.equal(f.store.stats().reservedSnapshotBytes,4*16+16384*(64+16));f.blocker.release();f.blocker.finish();await flush();assert.equal(f.runs.length,1);await f.runs[0].complete();assert.equal((await lease.ready).status,'ready');assert.ok(f.governor.diagnostics().used.retainedBytes>=32*Mi);}finally{await f.close();}
});

test('raw validated body stays charged after native EOF until actual core admit creates the canonical chunk',async()=>{
 const f=fixture();try{const lease=f.acquire('visible');await flush();const value=await f.runs[0].stage('N'.repeat(16));f.runs[0].cleanup();await flush();assert.equal(f.governor.diagnostics().used.readers,0);assert.ok(f.governor.diagnostics().used.retainedBytes>32*Mi,'raw handoff pin is not the fixed store envelope');assert.equal(f.store.stats().entries,0);f.runs[0].finishStaged(value);assert.equal((await lease.ready).status,'ready');assert.equal(f.store.stats().entries,1);assert.equal(f.governor.diagnostics().used.retainedBytes,32*Mi);}finally{await f.close();}
});

test('already-observed conflicting class bodies fail coherence instead of choosing whichever Promise wins',async()=>{
 const f=fixture();try{const a=f.acquire('prefetch','prefetch');await flush();const b=f.acquire('visible');await flush();assert.equal(f.runs.length,2);const first=await f.runs[0].stage('N'.repeat(16));await assert.rejects(f.runs[1].stage('A'.repeat(16)),/Conflicting observed reference/);f.runs[0].finishStaged(first);f.runs[1].cleanup();const values=await Promise.all([a.ready,b.ready]);assert.ok(values.every(value=>value.status==='failed'&&value.sequence===undefined));assert.equal(f.store.stats().entries,0);}finally{await f.close();}
});

test('wrong-source staged body cannot poison or populate canonical current reference coverage',async()=>{
 const f=fixture();try{const lease=f.acquire('visible');await flush();await assert.rejects(f.runs[0].complete('N'.repeat(16),{chrom:'chr2'}),/identity|bounds/i);const value=await lease.ready;assert.equal(value.status,'failed');assert.equal(value.sequence,undefined);assert.equal(f.store.stats().entries,0);}finally{await f.close();}
});

test('actor retirement and same-actor new session cannot borrow a late old body or decoder credit',async()=>{
 const old=fixture({capacity:{...policy.capacity,readers:1},foregroundReserve:{...policy.foregroundReserve,readers:0}});let next;
 try{const stale=old.acquire('old');await flush();old.retire();await stale.ready;next=fixture({governor:old.governor});const current=next.acquire('current');await flush();assert.equal(next.runs.length,0);assert.equal(old.governor.diagnostics().used.readers,1);
  old.runs[0].resolveLate(Object.freeze({genome:'hg38',chrom:'chr1',start:0,end:16,sequence:'A'.repeat(16),source:'UCSC'}));await flush();assert.equal(old.store.stats().entries,0);assert.equal(next.store.stats().entries,0);old.runs[0].cleanup();await flush();assert.equal(next.runs.length,1);await next.runs[0].complete();assert.equal((await current.ready).sequence,'N'.repeat(16));assert.equal(old.store.stats().entries,0);
 }finally{await next?.close();await old.close();}
});

test('explicit pending resources fail closed rather than downgrading to ungoverned requests',()=>{
 let native=0;for(const resources of [undefined,null,{}])assert.throws(()=>createReferenceSequenceStore({actorId:'actor',sessionToken:{},resources,request:async()=>{native++;}}),TypeError);assert.equal(native,0);
});

test('native completion without its exact prefunded handoff cannot launder a plain body into source readiness',async()=>{
 const f=fixture();try{const lease=f.acquire('visible');await flush();f.runs[0].resolveLate(Object.freeze({genome:'hg38',chrom:'chr1',start:0,end:16,sequence:'N'.repeat(16),source:'UCSC'}));const value=await lease.ready;assert.equal(value.status,'failed');assert.equal(value.sequence,undefined);assert.equal(f.store.stats().entries,0);assert.equal(f.governor.diagnostics().used.readers,1);f.runs[0].cleanup();await flush();assert.equal(f.governor.diagnostics().used.readers,0);}finally{await f.close();}
});

test('reentrant admitted notification release before actual transport cannot strand native debit',async()=>{
 const f=fixture();let lease,admitted=0,released=0,failure;
 try{
  lease=f.acquire('visible','visible-sequence',{onUpdate:value=>{if(lease&&!value.resourceState&&value.loading&&f.runs.length===0){admitted++;if(admitted===2){released++;lease.release();}}}});
  await flush();assert.equal(admitted,2,'one ticket-ready observation and one actual pre-dispatch observation');assert.equal(released,1);assert.equal(f.runs.length,0);assert.equal((await lease.ready).status,'cancelled');assert.equal(f.governor.diagnostics().used.readers,0,'no delegate ran, so no native cleanup callback can ever refund this debit');
 }catch(error){failure=error;throw error;}
 finally{try{await f.close();}catch(error){if(!failure)throw error;failure.cleanupFailure={name:error.name,message:error.message};}}
});
