import * as baseline from '../../shared/editor-draft-codec.js';
import * as candidate from 'candidate-codec';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {canonicalInput} from '../../shared/analysis-run.js';
import {reverseComplement} from '../../shared/model.js';
const equal=(a,b,message)=>{if(a!==b)throw Error(message);};
const encoder=new TextEncoder(),noble=bytes=>bytesToHex(sha256(bytes));
const errorOf=fn=>{try{fn();return null;}catch(error){return `${error.name}:${error.message}`;}};
function fixture(name){
 const strand=name==='reverse-queued'?'-':'+',base='ACGT'.repeat(25000),operations=[];let sequence=base;
 const payloads=name!=='single'?[{start:0,end:1,sequence:'T'},{start:50,end:51,sequence:''},{start:75,end:75,sequence:'A'},...Array.from({length:5},(_,i)=>({start:100+i,end:101+i,sequence:'G'}))]:[{start:0,end:1,sequence:'T'}];
 for(const [i,payload]of payloads.entries()){const expectedSequence=sequence;sequence=sequence.slice(0,payload.start)+payload.sequence+sequence.slice(payload.end);operations.push({id:`operation-${i}`,payload:{...payload,strand},expectedSequence,nextSequence:sequence});}
 const show=s=>strand==='-'?reverseComplement(s):s;
 return {strand,draft:{sequence:show(sequence),parentSequence:show(base),time:1,journal:{baseSequence:base,baseRevision:0,source:{genome:'custom',chrom:'synthetic-sha',start:0},operations}}};
}
function timed(fn){const start=performance.now(),value=fn(),returned=performance.now();if(typeof value!=='string')throw Error('Digest/codec must return synchronously');let checksum=0;for(let i=0;i<value.length;i++)checksum=(checksum+value.charCodeAt(i))>>>0;return {value,sample:{codecMs:returned-start,withConsumptionMs:performance.now()-start,length:value.length,checksum}};}
window.runShaFeasibility=async({scenario,first='noble',warmup=20,samples=100})=>{
 const report=window.__shaReport={schema:'biolens-browser-sha-feasibility/1',scenario,first,warmup,samples,complete:false,phase:'initialize',scriptEvaluationMs:{...window.__shaScriptTimes},errors:[],cold:{},series:[],validation:{},limitations:'Synthetic synchronous codec only; no React, localStorage, EventTiming, input or GPU acceptance. Consumption is an explicit full character scan, not a production workload. Timings are same-page performance.now; all raw observations retained.'};
 try{
  const start=performance.now(),hasher=await window.hashwasm.createSHA256();report.initializationMs=performance.now()-start;
  const wasm=bytes=>hasher.init().update(bytes).digest('hex');candidate.installCandidate(wasm);
  const f=fixture(scenario),functions={noble:()=>baseline.encodeEditorDraftSync(f.draft,{strand:f.strand}),wasm:()=>candidate.encodeEditorDraftSync(f.draft,{strand:f.strand})};
  report.phase='first-calls';const outputs={};for(const name of first==='noble'?['noble','wasm']:['wasm','noble']){const result=timed(functions[name]);outputs[name]=result.value;report.cold[name]=result.sample;}equal(outputs.noble,outputs.wasm,'Cold envelope differs');
  report.phase='validate';let seed=0x56a12026;const next=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0;};const strings=['','abc','a'.repeat(100000),'\u0000\ud800\udfff\u03bb\ud83e\uddec'];
  for(let i=0;i<128;i++){let text='';const length=next()%4096;for(let j=0;j<length;j++)text+=String.fromCharCode(next()%65536);strings.push(text);}
  for(const text of strings){const bytes=encoder.encode(text),oracle=bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));equal(noble(bytes),oracle,'Noble vector mismatch');equal(wasm(bytes),oracle,'WASM vector mismatch');equal(wasm(bytes),oracle,'WASM reset mismatch');const mid=Math.floor(bytes.length/2);equal(hasher.init().update(bytes.subarray(0,mid)).update(bytes.subarray(mid)).digest('hex'),oracle,'WASM split update mismatch');}
  let nested={};for(let i=0;i<50;i++)nested={child:nested};const malformed=[{...f.draft,sequence:'N'.repeat(100001)},{...f.draft,sequence:'!'},{...f.draft,journal:{...f.draft.journal,source:{genome:'custom',chrom:'x',start:-1}}},{...f.draft,extra:nested},{...f.draft,message:'\u0000'.repeat(400000)}];
  for(const draft of malformed){const error=errorOf(()=>baseline.encodeEditorDraftSync(draft,{strand:f.strand}));if(!error)throw Error('Expected malformed refusal');equal(errorOf(()=>candidate.encodeEditorDraftSync(draft,{strand:f.strand})),error,'Error boundary differs');}
  const corrupt=JSON.parse(outputs.wasm);corrupt.integrity.digest='0'.repeat(64);const corruptRaw=JSON.stringify(corrupt);
  for(const codec of [baseline,candidate]){
   equal(canonicalInput(codec.decodeEditorDraftSync(outputs.wasm,{strand:f.strand}).draft),canonicalInput(f.draft),'Exact recovery roundtrip differs');
   equal(canonicalInput(codec.decodeEditorDraftSync(JSON.stringify(f.draft),{strand:f.strand}).draft),canonicalInput(f.draft),'Legacy recovery differs');
   const rejected=codec.decodeEditorDraftSync(corruptRaw,{strand:f.strand});equal(rejected.status,'invalid','Corrupt digest accepted');equal(rejected.raw,corruptRaw,'Corrupt recovery bytes discarded');
  }
  report.validation={unicodeCases:strings.length,malformedCases:malformed.length,exactEnvelope:true,bothDecoders:true,corruptedIntegrityRetained:true,exactRoundtrip:true,legacy:true,splitReset:true,operationCount:f.draft.journal.operations.length,envelopeSha256:noble(encoder.encode(outputs.noble))};
  const bytes=encoder.encode(canonicalInput(baseline.prepareEditorDraftBody(f.draft,{strand:f.strand})));report.inputBytes=bytes.length;
  for(const scope of ['whole-codec','hash-only']){
   const run=scope==='whole-codec'?functions:{noble:()=>noble(bytes),wasm:()=>wasm(bytes)};
   for(const [phase,count]of [['warmup',warmup],['measured',samples]]){
    report.phase=`${scope}-${phase}`;
    for(let i=0;i<count;i++){const pair={scope,phase,index:i,order:(i+(first==='wasm'?1:0))%2?['wasm','noble']:['noble','wasm']},values={};for(const name of pair.order){const result=timed(run[name]);values[name]=result.value;pair[name]=result.sample;}equal(values.noble,values.wasm,'Measured output differs');report.series.push(pair);}
   }
  }
  report.phase='complete';report.complete=true;return report;
 }catch(error){report.errors.push({phase:report.phase,message:String(error.message).slice(0,500)});throw error;}
};
