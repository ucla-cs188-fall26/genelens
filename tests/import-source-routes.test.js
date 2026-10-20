import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,mkdir,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createImportContext,importReferenceBaseline} from '../shared/import-source-context.js';

test('real import route honors preview assembly/all contigs, rejects stale context and atomically undoes',{timeout:20000},async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'biolens-import-source-'));await mkdir(path.join(directory,'cache'));
 const contigs={chr1:1000,chr2:1000};
 for(const genome of ['hg38','mm39']){const url=`https://api.genome.ucsc.edu/list/chromosomes?genome=${genome}`;await writeFile(path.join(directory,'cache',crypto.createHash('sha256').update(url).digest('hex')+'.json'),JSON.stringify({time:Date.now(),value:{chromosomes:contigs}}));}
 // Synthetic provider-cache fixtures exercise the real route without network
 // access; neither this DNA nor these small contig sizes are biological data.
 const sequenceUrl='https://api.genome.ucsc.edu/getData/sequence?genome=hg38;chrom=chr1;start=0;end=96';
 await writeFile(path.join(directory,'cache',crypto.createHash('sha256').update(sequenceUrl).digest('hex')+'.json'),JSON.stringify({time:Date.now(),value:{dna:'ACGT'.repeat(24)}}));
 // Let the OS allocate a free port; random fixed ranges can collide with
 // unrelated local services. Read the real listener address from server output.
 const child=spawn(process.execPath,['server/index.js'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',BIOLENS_DATA:directory},stdio:'pipe'});let logs='',stdout='',base=null;child.stderr.on('data',c=>logs+=c);
 child.stdout.on('data',chunk=>{stdout=(stdout+chunk).slice(-8192);const match=stdout.match(/BioLens server listening on http:\/\/127\.0\.0\.1:(\d+)/);if(match)base=`http://127.0.0.1:${match[1]}/api`;});
 try{
  let ready=false;for(let i=0;i<80;i++){if(child.exitCode!==null)throw Error(logs);try{if(base&&(await fetch(base+'/health',{signal:AbortSignal.timeout(300)})).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,50));}assert.ok(ready,logs||stdout);
  const auth=await fetch(base+'/auth/guest',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}),headers={'Content-Type':'application/json',Cookie:auth.headers.get('set-cookie').split(';')[0]};
  const post=(url,body)=>fetch(base+url,{method:'POST',headers,body:JSON.stringify(body)});
  let work=await (await post('/workspaces',{name:'Explicit import source'})).json();
  const event=async(type,payload)=>{const r=await post(`/workspaces/${work.id}/events`,{id:crypto.randomUUID(),revision:work.revision,type,payload});assert.equal(r.status,200,await r.clone().text());work=(await r.json()).workspace;};
  await event('load',{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT'.repeat(24),source:'UCSC',tracks:[]});
  await event('browse',{genome:'mm39',chrom:'chr1',start:0,end:96});const original=work.state.sequence;
  const text='chr1\t2\t8\tfirst\nchr2\t10\t20\tsecond',request={format:'bed',text,name:'Mouse source',revision:work.revision};request.context=await createImportContext({...request,workspaceId:work.id,assembly:'mm39',contigs});
  assert.equal((await post(`/workspaces/${work.id}/import-tracks`,{...request,context:undefined})).status,400);
  assert.equal((await post(`/workspaces/${work.id}/import-tracks`,{...request,text:text+'\nchr1\t30\t31'})).status,409);
  let response=await post(`/workspaces/${work.id}/import-tracks`,request);assert.equal(response.status,200,await response.clone().text());work=(await response.json()).workspace;
  assert.equal(work.state.sequence,original);assert.deepEqual(work.state.tracks.map(t=>[t.assembly,t.contig]),[['mm39','chr1'],['mm39','chr2']]);assert.equal(work.events.at(-1).payload.actions.length,2);
  const retained=structuredClone(work.state.tracks);assert.equal((await post(`/workspaces/${work.id}/import-tracks`,request)).status,409);
  response=await post(`/workspaces/${work.id}/undo`,{});assert.equal(response.status,200,await response.clone().text());work=(await response.json()).workspace;assert.deepEqual(work.state.tracks,[]);assert.equal(work.state.sequence,original);
  response=await post(`/workspaces/${work.id}/undo`,{redo:true});assert.equal(response.status,200);work=(await response.json()).workspace;assert.deepEqual(work.state.tracks,retained);
  const unresolved={...request,revision:work.revision,name:'Unresolved'};unresolved.context=await createImportContext({...unresolved,workspaceId:work.id,assembly:null,contigs:null});response=await post(`/workspaces/${work.id}/import-tracks`,unresolved);assert.equal(response.status,200);work=(await response.json()).workspace;assert.equal(work.state.tracks.at(-1).features[0].anchor.assembly,null);assert.equal(work.state.sequence,original);
  await event('edit',{start:0,end:1,sequence:'T'});
  const vcf={format:'vcf',name:'Original REF review',revision:work.revision,text:'##fileformat=VCFv4.5\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\nchr1\t1\tmatch\tA\tG\t.\tPASS\t.\nchr1\t2\tmismatch\tA\tG\t.\tPASS\t.\nchr2\t1\tother\tA\tG\t.\tPASS\t.\n'};
  vcf.context=await createImportContext({...vcf,workspaceId:work.id,assembly:'hg38',contigs,reference:importReferenceBaseline(work.state,'hg38')});
  assert.equal((await post(`/workspaces/${work.id}/import-tracks`,{...vcf,context:{...vcf.context,referenceBaselineHash:'wrong'}})).status,409);
  response=await post(`/workspaces/${work.id}/import-tracks`,vcf);assert.equal(response.status,200,await response.clone().text());work=(await response.json()).workspace;
  assert.deepEqual(work.state.tracks.slice(-2).flatMap(t=>t.features.flatMap(f=>f.details.variantRecords)).map(v=>v.referenceMatch),[true,false,null]);
  assert.equal(work.state.sequence,'T'+original.slice(1));assert.equal(work.state.reference,original);
  assert.equal((await post(`/workspaces/${work.id}/import-tracks`,vcf)).status,409);
 }finally{if(child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}}
});
