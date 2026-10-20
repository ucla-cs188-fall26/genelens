import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readIgsrExactSample,parseIgsrExactSample,IGSR_EXACT_IDS,IGSR_RECORD_LIMITS} from './read-igsr-exact-sample.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const source=id=>({_source:{name:id,biosampleId:null,synonyms:[],relatedSample:[]}});
function fixture(id='HGDP00855',{raw=Buffer.from(JSON.stringify(source(id))),status=200,redirected=false,responseUrl,headers={},chunks}={}){
 const calls=[];let reads=0,cancelled=false;
 const fetchImpl=async(url,options)=>{calls.push({url,options});let index=0;const values=chunks??[raw];return {url:responseUrl??url,status,ok:status>=200&&status<300,redirected,headers:{get:name=>Object.hasOwn(headers,name)?headers[name]:name==='content-type'?'application/json':name==='content-length'?String(raw.length):null},body:{getReader:()=>({read:async()=>{reads++;return index<values.length?{done:false,value:values[index++]}:{done:true};},cancel:async()=>{cancelled=true;},releaseLock(){}}),cancel:async()=>{cancelled=true;}}};};
 return {fetchImpl,calls,raw,get reads(){return reads;},get cancelled(){return cancelled;}};
}

test('inert import and exact allowlist reject arbitrary identifiers/URLs before transport',async()=>{
 let calls=0;const fetchImpl=async()=>{calls++;throw Error('must not fetch');};
 for(const id of ['HGDP00001','S_Mayan-1','HGDP00855?x=1','https://example.org/','../HGDP00855',null,{},'HGDP00855 '])await assert.rejects(readIgsrExactSample(id,{fetchImpl}),/allowlist/);
 await assert.rejects(readIgsrExactSample('HGDP00855'),/explicitly supplied/);assert.equal(calls,0);
});

test('both exact IDs preserve original raw bytes/hash and unadjudicated null/empty metadata with one GET',async()=>{
 for(const id of IGSR_EXACT_IDS){const raw=Buffer.from(' \n'+JSON.stringify(source(id))+'\r\n'),f=fixture(id,{raw,chunks:[raw.subarray(0,3),raw.subarray(3)]}),result=await readIgsrExactSample(id,f);assert.deepEqual(result.rawBytes,raw);assert.equal(result.sha256,hash(raw));assert.equal(result.observedBytes,raw.length);assert.equal(result.retainedBytes,raw.length);assert.equal(result.rawIsCompleteBody,true);assert.equal(result.metadata.status,'UNADJUDICATED_METADATA');assert.equal(result.metadata.biosampleId,null);assert.deepEqual(result.metadata.synonyms,[]);assert.deepEqual(result.metadata.relatedSample,[]);assert.equal(result.metadata.eligibilityAssessed,false);assert.equal(result.metadata.rightsAssessed,false);assert.equal(result.scientificAcceptance,false);assert.equal(result.hardKernelDeadline,false);assert.equal(result.cancellationCompletionCertified,false);assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,`https://www.internationalgenome.org/api/beta/sample/${id}`);assert.equal(f.calls[0].options.method,'GET');assert.equal(f.calls[0].options.redirect,'error');assert.equal(f.calls[0].options.headers.Accept,'application/json');assert.equal(f.calls[0].options.headers['Accept-Encoding'],'identity');assert.ok(f.calls[0].options.signal instanceof AbortSignal);}
});

test('literal aliases and relationship declarations are preserved without following them or deciding independence',async()=>{
 const record=source('HGDP00855');Object.assign(record._source,{biosampleId:'SIMULATED_BIOSAMPLE',synonyms:['SIMULATED_ALIAS','https://not-followed.invalid'],relatedSample:[{relatedSampleName:'SIMULATED_RELATED',relationship:'SIMULATED_RELATION'}],source:[{url:'https://not-followed.invalid'}],dataCollections:[{dataReusePolicy:'SIMULATED_ONLY'}]});const f=fixture('HGDP00855',{raw:Buffer.from(JSON.stringify(record))}),result=await readIgsrExactSample('HGDP00855',f);assert.equal(f.calls.length,1);assert.deepEqual(result.metadata.synonyms,record._source.synonyms);assert.deepEqual(result.metadata.relatedSample,record._source.relatedSample);assert.match(result.metadata.nullAndEmptyMeaning,/not evidence/);assert.equal(result.metadata.rightsAssessed,false);
});

test('success and HTTP failure retain bounded selected response provenance without collecting cookies or credentials',async()=>{
 const allowed=['content-type','content-length','content-encoding','content-range','etag','last-modified','x-igsr-api','x-igsr-api-version'];
 for(const status of [200,502]){
  const f=fixture('HGDP00855',{status,headers:{etag:'"SIMULATED-etag"','last-modified':'SIMULATED-date','x-igsr-api':'SIMULATED FastAPI marker','x-igsr-api-version':'SIMULATED-version','set-cookie':'SECRET_COOKIE',authorization:'SECRET_AUTH'}}),fetchImpl=async(...args)=>{const response=await f.fetchImpl(...args),get=response.headers.get;response.headers.get=name=>{assert.ok(allowed.includes(name));return get(name);};return response;};
  let observed;if(status===200)observed=await readIgsrExactSample('HGDP00855',{fetchImpl});else await assert.rejects(readIgsrExactSample('HGDP00855',{fetchImpl}),error=>{observed=error.observation;return true;});
  assert.equal(observed.actualHTTPstatus,status);assert.equal(observed.finalURL,f.calls[0].url);assert.equal(observed.selectedResponseHeaders.etag,'"SIMULATED-etag"');assert.equal(observed.selectedResponseHeaders['x-igsr-api'],'SIMULATED FastAPI marker');assert.equal(observed.selectedResponseHeaders['x-igsr-api-version'],'SIMULATED-version');assert.equal(observed.selectedResponseHeaders['set-cookie'],undefined);assert.equal(observed.selectedResponseHeaders.authorization,undefined);assert.equal(new Date(observed.startedAt).toISOString(),observed.startedAt);assert.equal(new Date(observed.observedAt).toISOString(),observed.observedAt);assert.equal(typeof observed.elapsedWallClockMs,'number');assert.match(observed.clock,/wall clock/);assert.equal(observed.scientificAcceptance,false);assert.equal(f.calls.length,1);
 }
});

test('selected header provenance accepts exactly1024characters and refuses overflow without truncation or body reads',async()=>{
 const accepted=fixture('HGDP00855',{headers:{etag:'x'.repeat(1024)}}),result=await readIgsrExactSample('HGDP00855',accepted);assert.equal(result.selectedResponseHeaders.etag.length,1024);
 const refused=fixture('HGDP00855',{headers:{etag:'x'.repeat(1025)}});await assert.rejects(readIgsrExactSample('HGDP00855',refused),error=>{assert.match(error.message,/provenance bound/);assert.equal(error.observation.actualHTTPstatus,200);assert.equal(error.observation.finalURL,refused.calls[0].url);assert.equal(error.observation.selectedResponseHeaders.etag,undefined);assert.equal(error.observation.observedBytes,0);return true;});assert.equal(refused.reads,0);assert.equal(refused.cancelled,true);
});

test('non200, redirects, foreign finalURL, ranges, encodings and nonJSON reject before body reads',async()=>{
 for(const patch of [{status:206},{status:404},{status:500},{redirected:true},{responseUrl:'https://example.invalid/'},{headers:{'content-range':''}},{headers:{'content-range':'bytes 0-1/20'}},{headers:{'content-encoding':'gzip'}},{headers:{'content-encoding':''}},{headers:{'content-type':'text/html'}},{headers:{'content-type':'application/json; charset=iso-8859-1'}}]){const f=fixture('HGDP00855',patch);await assert.rejects(readIgsrExactSample('HGDP00855',f));assert.equal(f.reads,0);assert.equal(f.cancelled,true);assert.equal(f.calls.length,1);}
});

test('declared byte limits reject oversized or malformed lengths before reading',async()=>{
 for(const length of ['65537','-1','1.5','1e4','NaN','9007199254740992','1\n','65536\n']){const f=fixture('HGDP00855',{headers:{'content-length':length}});await assert.rejects(readIgsrExactSample('HGDP00855',f),/Declared/);assert.equal(f.reads,0);}
});

test('exact 64KiB JSON body succeeds with identity encoding and absent declaredlength',async()=>{
 const record=source('HGDP00855'),initial=Buffer.from(JSON.stringify(record)),raw=Buffer.concat([initial,Buffer.alloc(IGSR_RECORD_LIMITS.bytes-initial.length,32)]),f=fixture('HGDP00855',{raw,headers:{'content-length':null,'content-encoding':'identity','content-type':'application/json; charset="UTF-8"'}}),result=await readIgsrExactSample('HGDP00855',f);assert.equal(result.observedBytes,65536);assert.deepEqual(result.rawBytes,raw);assert.equal(result.sha256,hash(raw));
});

test('observed oversize is rejected, counted and retains only honestly labeled bounded prefix',async()=>{
 const raw=Buffer.alloc(65537,32),f=fixture('HGDP00855',{raw,headers:{'content-length':null}});await assert.rejects(readIgsrExactSample('HGDP00855',f),error=>{assert.match(error.message,/Observed/);assert.equal(error.observation.observedBytes,65537);assert.equal(error.observation.retainedBytes,65536);assert.equal(error.observation.rawIsCompleteBody,false);assert.equal(error.observation.bodyComplete,false);assert.deepEqual(error.observation.rawBytes,raw.subarray(0,65536));return true;});assert.equal(f.cancelled,true);
});

test('declared mismatch, invalid UTF8, invalid JSON and foreign exact identity preserve complete raw failure evidence',async()=>{
 for(const [raw,headers] of [[Buffer.from(JSON.stringify(source('HGDP00855'))),{'content-length':'1'}],[Buffer.from([0xc3,0x28]),{}],[Buffer.from('{broken'),{}],[Buffer.from(JSON.stringify(source('HGDP01012'))),{}]]){const f=fixture('HGDP00855',{raw,headers});await assert.rejects(readIgsrExactSample('HGDP00855',f),error=>{assert.equal(error.observation.rawIsCompleteBody,true);assert.deepEqual(error.observation.rawBytes,raw);assert.equal(error.observation.sha256,hash(raw));return true;});}
});

test('untyped or missing metadata fields never become negative alias/relationship claims',()=>{
 for(const patch of [{biosampleId:undefined},{biosampleId:''},{biosampleId:7},{synonyms:null},{synonyms:['']},{synonyms:[7]},{relatedSample:null},{relatedSample:[{}]},{relatedSample:[{relatedSampleName:'other',relationship:null}]}]){const record=source('HGDP00855');Object.assign(record._source,patch);assert.throws(()=>parseIgsrExactSample(Buffer.from(JSON.stringify(record)),'HGDP00855'));}
});

test('nonbyte chunks and missing bounded body reject without extra requests',async()=>{
 const f=fixture('HGDP00855',{chunks:[{byteLength:1}]});await assert.rejects(readIgsrExactSample('HGDP00855',f),/chunk/);assert.equal(f.calls.length,1);assert.equal(f.cancelled,true);await assert.rejects(readIgsrExactSample('HGDP00855',{fetchImpl:async url=>({url,status:200,ok:true,headers:{get:key=>key==='content-type'?'application/json':null}})}),/stream/);
});

test('transport failure after a partial body retains only the observed prefix and never claims completeness',async()=>{
 const prefix=Buffer.from('{"_source":'),failure=Error('SIMULATED stream interruption');let reads=0,cancelled=false;
 const fetchImpl=async url=>({url,status:200,ok:true,headers:{get:name=>name==='content-type'?'application/json':null},body:{getReader:()=>({read:async()=>{if(reads++===0)return {done:false,value:prefix};throw failure;},cancel:async()=>{cancelled=true;},releaseLock(){}})}});
 await assert.rejects(readIgsrExactSample('HGDP00855',{fetchImpl}),error=>{assert.equal(error,failure);assert.deepEqual(error.observation.rawBytes,prefix);assert.equal(error.observation.sha256,hash(prefix));assert.equal(error.observation.observedBytes,prefix.length);assert.equal(error.observation.bodyComplete,false);assert.equal(error.observation.rawIsCompleteBody,false);assert.equal(error.observation.scientificAcceptance,false);return true;});
 assert.equal(reads,2);assert.equal(cancelled,true);
});

test('clean EOF on truncated JSON records complete transport bytes but cannot produce accepted metadata',async()=>{
 const raw=Buffer.from('{"_source":'),f=fixture('HGDP01012',{raw});
 await assert.rejects(readIgsrExactSample('HGDP01012',f),error=>{assert.ok(error instanceof SyntaxError);assert.equal(error.observation.bodyComplete,true);assert.equal(error.observation.rawIsCompleteBody,true);assert.deepEqual(error.observation.rawBytes,raw);assert.equal(error.observation.sha256,hash(raw));assert.equal(error.observation.metadata,undefined);assert.equal(error.observation.scientificAcceptance,false);return true;});
 assert.equal(f.calls.length,1);
});

test('soft20s clock settles stalled fetch or body without claiming underlying native cancellation',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 try{
  let signal;const pending=readIgsrExactSample('HGDP00855',{fetchImpl:async(_url,options)=>{signal=options.signal;return new Promise(()=>{});}}),rejected=assert.rejects(pending,error=>{assert.match(error.message,/deadline/);assert.equal(error.observation.cancellationCompletionCertified,false);return true;});t.mock.timers.tick(20000);await rejected;assert.equal(signal.aborted,true);
  let reading=false,cancelled=false;const bodyPending=readIgsrExactSample('HGDP01012',{fetchImpl:async url=>({url,status:200,ok:true,headers:{get:key=>key==='content-type'?'application/json':null},body:{getReader:()=>({read:()=>{reading=true;return new Promise(()=>{});},cancel:()=>{cancelled=true;return new Promise(()=>{});},releaseLock(){}})}})}),bodyRejected=assert.rejects(bodyPending,/deadline/);for(let turn=0;turn<100&&!reading;turn++)await Promise.resolve();assert.equal(reading,true);t.mock.timers.tick(20000);await bodyRejected;assert.equal(cancelled,true);
 }finally{t.mock.timers.reset();}
});
