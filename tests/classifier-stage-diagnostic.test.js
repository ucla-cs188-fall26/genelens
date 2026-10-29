import {createClassifierNumericCapture} from '../server/classifier-numeric-diagnostic.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFile} from 'node:fs/promises';
import * as shutdown from '../server/python-shutdown.js';

// Fake child/clock only: actual classifier promise adapter, no process/model run.
const source=await readFile(new URL('../server/ancestry-classifier.js',import.meta.url),'utf8');
const tick=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const prefix='BIOLENS_CLASSIFIER_STAGE ';
const line=(stage,elapsedMs)=>prefix+JSON.stringify({stage,elapsedMs})+'\n';
const parser=async()=>(await import('../server/classifier-stage-diagnostic.js')).createClassifierStageCapture;
function fixture(){
 const timers=new Map(),spawns=[],stops=[];let serial=0;
 const child=Object.assign(new EventEmitter(),{pid:123,exitCode:null,signalCode:null,stdout:new EventEmitter(),stderr:new EventEmitter(),stdin:Object.assign(new EventEmitter(),{end(value){this.payload=value;}})});
 return {child,timers,spawns,stops,schedule(fn,ms){const id=++serial;timers.set(id,{fn,ms});return id;},unschedule(id){timers.delete(id);},exit(code=0){child.exitCode=code;child.emit('exit',code);child.emit('close',code);}};
}
function run(f,{enabled=false,createCapture,body={dosages:[0,1,2],model:{id:'controlled-model'}}}={}){
 const start=source.indexOf(' return new Promise((resolve,reject)=>{',source.indexOf('const operation=execute||')),end=source.indexOf('\n });});',start);assert.ok(start>0&&end>start);
 const execute=new Function('spawn','trackPython','stopPython','stopOwnedPythonWithDeadline','setTimeout','clearTimeout','runtime','script','directory','body','process','createClassifierStageCapture','createClassifierNumericCapture',source.slice(start,end)+'\n });');
 return execute((...args)=>{f.spawns.push(args);return f.child;},child=>child,async child=>{f.stops.push(child);},shutdown.stopOwnedPythonWithDeadline,f.schedule,f.unschedule,{exe:'controlled-python',args:[]},'controlled-script','controlled-directory',body,{env:enabled?{BIOLENS_CLASSIFIER_STAGE_DIAGNOSTIC:'1'}:{}},createCapture,createClassifierNumericCapture);
}

test('default adapter keeps exact stdout result/input and30s deadline without diagnostic allocation',async()=>{
 const f=fixture(),body={dosages:[0,1,2],model:{id:'original'}},task=run(f,{body,createCapture:()=>assert.fail('Default path allocated diagnostic capture')});
 assert.equal([...f.timers.values()][0].ms,30000);assert.equal(f.child.stdin.payload,JSON.stringify(body));assert.equal(f.spawns.length,1);assert.equal(f.spawns[0][2].windowsHide,true);
 const result={classification:'EUR',classifierConfidence:.9};f.child.stdout.emit('data',JSON.stringify(result));f.exit();assert.deepEqual(await task,result);assert.equal(f.timers.size,0);assert.deepEqual(f.stops,[]);
});

test('opt-in parser accepts only bounded ordered monotonic stage-only records and preserves ordinary stderr tail',async()=>{
 const capture=(await parser())();
 const first=line('startup',0);capture.feed(first.slice(0,7));capture.feed(first.slice(7));capture.feed('ordinary warning\n'+line('stdin-begin',1)+line('stdin-end',2));
 capture.finish();let status=capture.status();assert.deepEqual(status.records,[{stage:'startup',elapsedMs:0},{stage:'stdin-begin',elapsedMs:1},{stage:'stdin-end',elapsedMs:2}]);assert.equal(status.last.stage,'stdin-end');assert.equal(status.stderr,'ordinary warning\n');
 status.records[0].stage='tampered';assert.equal(capture.status().records[0].stage,'startup');
 const bad=(await parser())();bad.feed(line('startup',0));bad.feed(prefix+JSON.stringify({stage:'stdin-begin',elapsedMs:1,sample:'MUST NOT RETAIN'})+'\n');assert.equal(bad.status().last,null);assert.equal(JSON.stringify(bad.status()).includes('MUST NOT RETAIN'),false);
 const reversed=(await parser())();reversed.feed(line('stdin-end',2)+line('stdin-begin',1));assert.equal(reversed.status().last,null);
 const huge=(await parser())();huge.feed('x'.repeat(12000));huge.finish();assert.equal(huge.status().stderr,'x'.repeat(2000));assert.ok(huge.status().records.length<=13);
 for(const invalid of [line('arbitrary-path',1),line('startup',-1),prefix+'{"stage":"startup","elapsedMs":null}\n',prefix+'x'.repeat(9000)+'\n']){const value=(await parser())();value.feed(invalid);value.finish();assert.equal(value.status().last,null);assert.ok(value.status().records.length<=13);assert.ok(value.status().stderr.length<=2000);}
});

test('opt-in timeout reports only last verified stage after exact owned cleanup, never extends inference deadline',async()=>{
 const f=fixture(),task=run(f,{enabled:true,createCapture:await parser()});let settled=false;
 const rejected=assert.rejects(task,/Classifier inference timeout\..*Diagnostic last verified stage: stdin-end/).then(()=>{settled=true;});
 f.child.stderr.emit('data',line('startup',0)+line('stdin-begin',1)+line('stdin-end',2));
 const inference=[...f.timers.values()].find(timer=>timer.ms===30000);assert.ok(inference);inference.fn();await tick();assert.equal(settled,false);assert.deepEqual(f.stops,[f.child]);assert.ok([...f.timers.values()].some(timer=>timer.ms===5000));
 // Cleanup has its own deadline: a later valid diagnostic must not change the
 // stage snapshot attributed to the already-fired inference timeout.
 f.child.stderr.emit('data',line('import-numeric-begin',3));
 f.exit();await rejected;assert.equal(f.timers.size,0);assert.equal(f.spawns[0][2].env.BIOLENS_CLASSIFIER_STAGE_DIAGNOSTIC,'1');
});

test('opt-in preserves exact scientific stdout and ordinary error while malformed stage cannot become timeout provenance',async()=>{
 const f=fixture(),task=run(f,{enabled:true,createCapture:await parser()}),result={classification:'UNKNOWN',reason:'original result'};
 f.child.stderr.emit('data',line('startup',0));f.child.stdout.emit('data',JSON.stringify(result));f.exit();assert.deepEqual(await task,result);
 const g=fixture(),failure=run(g,{enabled:true,createCapture:await parser()}),rejected=assert.rejects(failure,/Classifier inference failed: original stderr/);g.child.stderr.emit('data',line('startup',0)+'original stderr');g.exit(1);await rejected;
 const h=fixture(),timeout=run(h,{enabled:true,createCapture:await parser()}),invalid=assert.rejects(timeout,error=>error.message.startsWith('Classifier inference timeout.')&&!error.message.includes('last verified stage:'));
 h.child.stderr.emit('data',line('startup',0)+line('stdin-begin',-1));[...h.timers.values()].find(timer=>timer.ms===30000).fn();await tick();h.exit();await invalid;
});

test('opt-in Python watchdog frames are bounded metadata copies without parent path or locals',async()=>{
 const capture=(await parser())();capture.feed('  File "C:\\PRIVATE-SAMPLE\\numeric-predictor.py", line 28 in load_numeric_model\n');assert.deepEqual(capture.status().stack,[]);
 capture.feed('Timeout (0:00:25)!\r\nThread 0x123:\r\n');
 const frame='  File "C:\\PRIVATE-SAMPLE\\numeric-predictor.py", line 28 in load_numeric_model\r\n';capture.feed(frame.slice(0,40));capture.feed(frame.slice(40));
 for(let index=0;index<20;index++)capture.feed('  File "<frozen importlib._bootstrap>", line 99 in _find_and_load\n');
 capture.finish();const status=capture.status();assert.equal(status.stack.length,8);assert.deepEqual(status.stack[0],{file:'numeric-predictor.py',line:28,function:'load_numeric_model'});assert.equal(JSON.stringify(status.stack).includes('PRIVATE-SAMPLE'),false);assert.ok(status.stderr.length<=2000);assert.ok(status.records.length<=13);
 status.stack[0].file='changed';assert.equal(capture.status().stack[0].file,'numeric-predictor.py');
});

test('diagnostic timeout includes only sanitized observed Python frames after original owned cleanup',async()=>{
 const f=fixture(),task=run(f,{enabled:true,createCapture:await parser()}),rejected=assert.rejects(task,error=>{
  assert.match(error.message,/Classifier inference timeout\./);assert.match(error.message,/load_numeric_model \(numeric-predictor.py:28\)/);assert.match(error.message,/pandas\/io\/api.py:31; site-packages/);assert.equal(error.message.includes('PRIVATE-SAMPLE'),false);return true;
 });
 f.child.stderr.emit('data',line('startup',0)+'Timeout (0:00:25)!\n  File "C:\\PRIVATE-SAMPLE\\numeric-predictor.py", line 28 in load_numeric_model\n');
 f.child.stderr.emit('data','  File "C:\\PRIVATE-SAMPLE\\site-packages\\pandas\\io\\api.py", line 31 in <module>\n');
 const inference=[...f.timers.values()].find(timer=>timer.ms===30000);assert.ok(inference);inference.fn();await tick();assert.deepEqual(f.stops,[f.child]);f.exit();await rejected;assert.equal(f.timers.size,0);
});
test('all-frozen timeout head delivers one later script context with explicit observed gap after owned cleanup',async()=>{
 const f=fixture(),task=run(f,{enabled:true,createCapture:await parser()}),rejected=assert.rejects(task,error=>{
  assert.match(error.message,/get_code \(<frozen importlib\._bootstrap_external>:7\) \.\.\. \[3 observed frame records omitted\] \.\.\. load_numeric_model \(numeric-predictor.py:28\)/);assert.equal(error.message.includes('PRIVATE-SAMPLE'),false);return true;
 });
 f.child.stderr.emit('data',line('startup',0)+'Timeout (0:00:25)!\nThread 0x123 (most recent call first):\n'+Array.from({length:10},(_,index)=>`  File "<frozen importlib._bootstrap_external>", line ${index+1} in get_code\n`).join('')+'  File "C:\\PRIVATE-SAMPLE\\numeric-predictor.py", line 28 in load_numeric_model\n');
 const inference=[...f.timers.values()].find(timer=>timer.ms===30000);assert.ok(inference);inference.fn();await tick();assert.deepEqual(f.stops,[f.child]);assert.ok([...f.timers.values()].some(timer=>timer.ms===5000));f.exit();await rejected;assert.equal(f.timers.size,0);
});

test('opt-in adapter emits all verified phases and host startup offsets only after exact owned close',async()=>{
 const observed=[],original=console.error;console.error=value=>observed.push(value);try{
  const f=fixture(),task=run(f,{enabled:true,createCapture:await parser()}),result={classification:'EUR',classifierConfidence:.9};f.child.emit('spawn');f.child.stderr.emit('data',line('startup',0)+line('stdin-begin',1)+line('stdin-end',2)+'BIOLENS_CLASSIFIER_NUMERIC {"stage":"numpy-begin","elapsedMs":3}\n'+'BIOLENS_CLASSIFIER_NUMERIC {"stage":"numpy-end","elapsedMs":10}\n');assert.equal(observed.some(value=>value.startsWith('BIOLENS_CLASSIFIER_PHASE_OBSERVATION ')),false);f.child.stdout.emit('data',JSON.stringify(result));f.exit();assert.deepEqual(await task,result);assert.equal(f.timers.size,0);const report=JSON.parse(observed.find(value=>value.startsWith('BIOLENS_CLASSIFIER_PHASE_OBSERVATION ')).slice('BIOLENS_CLASSIFIER_PHASE_OBSERVATION '.length));assert.equal(report.outcome,'completed');assert.equal(report.stages.length,3);assert.equal(report.numeric.records.length,2);assert.deepEqual(report.host.map(value=>value.event),['spawn-issued','spawned','first-verified-stage','process-close']);assert.ok(report.host.every(value=>Number.isFinite(value.elapsedMs)&&value.elapsedMs>=0));assert.equal(JSON.stringify(report).includes('original result'),false);
 }finally{console.error=original;}
});

test('timeout freezes numeric and outer phase evidence before owned cleanup',async()=>{
 const observed=[],original=console.error;console.error=value=>observed.push(value);try{
  const f=fixture(),task=run(f,{enabled:true,createCapture:await parser()}),rejected=assert.rejects(task,/Classifier inference timeout/);f.child.stderr.emit('data',line('startup',0)+'BIOLENS_CLASSIFIER_NUMERIC {"stage":"numpy-begin","elapsedMs":1}\n');[...f.timers.values()].find(timer=>timer.ms===30000).fn();await tick();assert.equal(observed.some(value=>value.startsWith('BIOLENS_CLASSIFIER_PHASE_OBSERVATION ')),false);f.child.stderr.emit('data','BIOLENS_CLASSIFIER_NUMERIC {"stage":"numpy-end","elapsedMs":30001}\n');f.exit();await rejected;const report=JSON.parse(observed.find(value=>value.startsWith('BIOLENS_CLASSIFIER_PHASE_OBSERVATION ')).slice('BIOLENS_CLASSIFIER_PHASE_OBSERVATION '.length));assert.equal(report.outcome,'timeout');assert.deepEqual(report.numeric.records,[{stage:'numpy-begin',elapsedMs:1}]);assert.equal(report.host.at(-1).event,'cleanup-confirmed');assert.equal(f.timers.size,0);
 }finally{console.error=original;}
});
