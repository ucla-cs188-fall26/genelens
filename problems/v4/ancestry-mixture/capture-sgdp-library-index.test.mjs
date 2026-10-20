// Fake transport/files only. ALL UNRUN by author; no real index/network/reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import {win32} from 'node:path';
import {createHash} from 'node:crypto';
import {readSGDPIndex,captureSGDPIndex,SGDP_INDEX_URL,SGDP_CAPTURE_LIMITS} from './capture-sgdp-library-index.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function transport({chunks=[Buffer.from('generated metadata')],status=200,headers={},url=SGDP_INDEX_URL,redirected=false,read=null,cancel=()=>Promise.resolve()}={}){
 const calls=[];let index=0,reads=0,cancels=0;
 const fetchImpl=async(...args)=>{calls.push(args);return {status,url,redirected,headers:{get:key=>headers[key]??null},body:{getReader:()=>({read:async()=>{reads++;return read?read(reads):index<chunks.length?{done:false,value:chunks[index++]}:{done:true};},cancel(){cancels++;return cancel();},releaseLock(){}})}};};
 return {fetchImpl,calls,get reads(){return reads;},get cancels(){return cancels;}};
}
const clock={now:()=>0,wallNow:()=>1000,setTimer:()=>1,clearTimer:()=>{}};
test('one explicit immutable GET retains raw hash and provenance but never invokes parser or follows file URLs',async()=>{
 const raw=Buffer.from('https://untrusted.invalid/FASTQ\n'),f=transport({chunks:[raw]});const result=await readSGDPIndex({fetchImpl:f.fetchImpl,...clock,url:'https://other.invalid'});
 assert.equal(f.calls.length,1);assert.equal(f.calls[0][0],SGDP_INDEX_URL);assert.match(SGDP_INDEX_URL,/c61334fead2ed63e77aaa0a9855c04a21ea4ee3f/);assert.equal(f.calls[0][1].method,'GET');assert.equal(f.calls[0][1].redirect,'error');assert.equal(f.calls[0][1].headers['Accept-Encoding'],'identity');assert.deepEqual(result.rawBytes,raw);assert.equal(result.sha256,hash(raw));assert.equal(result.complete,true);assert.equal(result.bodyComplete,true);assert.equal(result.transportAccepted,true);assert.equal(result.parserExecuted,false);assert.equal(result.scientificAcceptance,false);assert.equal(result.sourceOriginVerified,false);assert.equal(result.rootAuthorityInferred,false);assert.equal(result.cancellationCompletionCertified,false);
 await assert.rejects(readSGDPIndex(),/Explicit/);
});
test('HTTP error and length mismatch preserve complete raw body but do not claim accepted transport',async()=>{
 for(const options of [{status:404},{headers:{'content-length':'2'}}]){const f=transport({chunks:[Buffer.from('error-body')],...options}),result=await readSGDPIndex({fetchImpl:f.fetchImpl,...clock});assert.equal(result.bodyComplete,true);assert.equal(result.transportAccepted,false);assert.equal(result.complete,false);assert.equal(result.rawBytes.toString(),'error-body');assert.equal(f.calls.length,1);assert.ok(result.error);}
});
test('redirect range encoding oversized declaration and header overflow refuse reads with bounded retained provenance',async()=>{
 for(const options of [{redirected:true},{url:'https://redirect.invalid'},{headers:{'content-range':'bytes 0-1/2'}},{headers:{'content-encoding':'gzip'}},{headers:{'content-length':String(SGDP_CAPTURE_LIMITS.bodyBytes+1)}},{headers:{etag:'漢'.repeat(1000)}}]){const f=transport(options),result=await readSGDPIndex({fetchImpl:f.fetchImpl,...clock});assert.equal(result.complete,false);assert.equal(result.bodyComplete,false);assert.equal(result.retainedBytes,0);assert.equal(f.reads,0);assert.ok(Buffer.byteLength(result.error)<=2000);if(options.headers?.etag){assert.deepEqual(result.headersTruncated,['etag']);assert.ok(Buffer.byteLength(result.headers.etag)<=512);}}
});
test('body overflow and stream error retain bounded original prefix without retry or false completion',async()=>{
 const raw=Buffer.alloc(SGDP_CAPTURE_LIMITS.bodyBytes+2,65),f=transport({chunks:[raw]}),result=await readSGDPIndex({fetchImpl:f.fetchImpl,...clock});assert.equal(result.retainedBytes,SGDP_CAPTURE_LIMITS.bodyBytes);assert.equal(result.sha256,hash(raw.subarray(0,SGDP_CAPTURE_LIMITS.bodyBytes)));assert.equal(result.bodyComplete,false);assert.equal(result.complete,false);assert.equal(f.cancels,1);assert.equal(f.calls.length,1);
 const failing=transport({read:count=>{if(count===1)return {done:false,value:Buffer.from('prefix')};throw Error('stream broke');}}),partial=await readSGDPIndex({fetchImpl:failing.fetchImpl,...clock});assert.equal(partial.rawBytes.toString(),'prefix');assert.equal(partial.bodyComplete,false);assert.match(partial.error,/stream broke/);
});
test('empty chunks have finite read cap and no per-chunk retained allocation',async()=>{
 const f=transport({read:()=>({done:false,value:new Uint8Array()})}),result=await readSGDPIndex({fetchImpl:f.fetchImpl,...clock});assert.equal(f.reads,SGDP_CAPTURE_LIMITS.maxReads);assert.equal(result.retainedBytes,0);assert.equal(result.bodyComplete,false);assert.match(result.error,/read count cap/);assert.equal(f.cancels,1);
});
test('soft timeout retains partial bytes and does not await an unending cancellation',async()=>{
 let expire;const f=transport({read:count=>{if(count===1)return {done:false,value:Buffer.from('prefix')};expire();return new Promise(()=>{});},cancel:()=>new Promise(()=>{})});
 const result=await readSGDPIndex({fetchImpl:f.fetchImpl,...clock,setTimer:callback=>{expire=callback;return 1;}});assert.equal(result.rawBytes.toString(),'prefix');assert.equal(result.bodyComplete,false);assert.equal(result.complete,false);assert.match(result.error,/soft deadline/);assert.equal(f.cancels,1);assert.equal(result.hardKernelDeadline,false);assert.equal(result.cancellationCompletionCertified,false);
});
function fakeIO({failReceipt=false}={}){
 const files=new Map(),directories=new Set(),writes=[];let syncs=0;
 return {files,directories,writes,get syncs(){return syncs;},async lstat(){return {isDirectory:()=>true,isSymbolicLink:()=>false};},async realpath(value){return value;},async mkdir(value){if(directories.has(value))throw Error('EEXIST');directories.add(value);},async open(file,flag){assert.equal(flag,'wx');if(files.has(file))throw Error('EEXIST');if(failReceipt&&file.endsWith('receipt.json'))throw Error('disk full');files.set(file,null);return {async writeFile(bytes){files.set(file,Buffer.from(bytes));writes.push(file);},async sync(){syncs++;},async close(){}};}};
}
test('writer uses exclusive fresh fixed archive leaf and persists success/error body receipts without parser acceptance',async()=>{
 for(const status of [200,404]){const io=fakeIO(),f=transport({status}),result=await captureSGDPIndex('sgdp-index-generated-'+status,{rootGo:true,fetchImpl:f.fetchImpl,io,...clock});assert.equal(result.directory,'D:\\BioLens-Verification-Archive\\metadata\\sgdp-index-generated-'+status);const receipt=JSON.parse(io.files.get(win32.join(result.directory,'receipt.json')));assert.equal(receipt.bodyComplete,true);assert.equal(receipt.complete,status===200);assert.equal(receipt.parserExecuted,false);assert.equal(io.files.get(win32.join(result.directory,'sequence.index.raw')).toString(),'generated metadata');assert.ok(io.files.has(win32.join(result.directory,status===200?'COMPLETED.json':'FAILED.json')));assert.equal(io.syncs,4);await assert.rejects(captureSGDPIndex('sgdp-index-generated-'+status,{rootGo:true,fetchImpl:f.fetchImpl,io,...clock}),/EEXIST/);assert.equal(f.calls.length,1);}
});
test('writer denies authority/path misuse before IO and preserves raw on later publication failure',async()=>{
 for(const name of ['../escape','sgdp-index-bad\n','D:/elsewhere'])await assert.rejects(captureSGDPIndex(name,{rootGo:true,fetchImpl:()=>assert.fail('network'),io:{lstat:()=>assert.fail('IO')}}));
 await assert.rejects(captureSGDPIndex('sgdp-index-denied',{fetchImpl:()=>assert.fail('network'),io:{lstat:()=>assert.fail('IO')}}),/GO/);
 const io=fakeIO({failReceipt:true}),f=transport();await assert.rejects(captureSGDPIndex('sgdp-index-failure',{rootGo:true,fetchImpl:f.fetchImpl,io,...clock}),/disk full/);assert.equal(f.calls.length,1);assert.ok([...io.files.keys()].some(file=>file.endsWith('sequence.index.raw')));assert.ok([...io.files.keys()].some(file=>file.endsWith('PUBLICATION_FAILED.json')));assert.ok(![...io.files.keys()].some(file=>file.endsWith('COMPLETED.json')));
});
