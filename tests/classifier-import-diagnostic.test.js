import {createClassifierNumericCapture} from '../server/classifier-numeric-diagnostic.js';
﻿import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createClassifierImportCapture} from '../server/classifier-import-diagnostic.js';
import {stopOwnedPythonWithDeadline} from '../server/python-shutdown.js';
const row=(module,self=10,cumulative=20)=>`import time: ${self} | ${cumulative} | ${module}\n`;
test('import observer retains bounded copied package timings across every split and CRLF',()=>{
 const text=row('sklearn.svm._libsvm',53,80).replace('\n','\r\n');
 for(let split=0;split<=text.length;split++){const c=createClassifierImportCapture();c.feed(Buffer.from(text.slice(0,split)));c.feed(Buffer.from(text.slice(split)));c.finish();assert.deepEqual(c.status().slowest,[{module:'sklearn.svm._libsvm',selfUs:53,cumulativeUs:80}]);}
 const c=createClassifierImportCapture();for(let i=0;i<40;i++)c.feed(row('scipy.module'+i,i,i+1));assert.equal(c.status().slowest.length,16);assert.equal(c.status().slowest[0].selfUs,39);const copied=c.status();copied.slowest[0].module='tampered';assert.notEqual(c.status().slowest[0].module,'tampered');
});
test('import observer rejects invalid timings/paths and caps records/oversize lines without retaining private data',()=>{
 const c=createClassifierImportCapture();c.feed('PRIVATE PATIENT VALUE\n');for(const line of ['import time: 1 | 2 | C:/PRIVATE/sample.py\n',row('scipy.stats',3,2),row('sklearn','9007199254740992','9007199254740992'),'import time: '+ 'PRIVATE'.repeat(2000)+'\n'])c.feed(line);
 c.feed(row('os'));for(let i=0;i<8300;i++)c.feed(row('numpy',1,1));c.finish();const s=c.status();assert.equal(s.observed,8192);assert.equal(s.overflow,true);assert.equal(s.invalid,3);assert.equal(s.slowest.length,16);assert.equal(JSON.stringify(s).includes('PRIVATE'),false);assert.equal(c.summary().includes('PRIVATE'),false);assert.match(c.summary(),/may perturb timing/);c.feed(row('sklearn',900,900));assert.deepEqual(c.status(),s);
});
const source=await readFile(new URL('../server/ancestry-classifier.js',import.meta.url),'utf8');
function fixture(enabled){
 const timers=new Map(),stops=[],spawns=[];let serial=0;
 const child=Object.assign(new EventEmitter(),{pid:31,exitCode:null,signalCode:null,stdout:new EventEmitter(),stderr:new EventEmitter(),stdin:Object.assign(new EventEmitter(),{end(value){this.value=value;}})});
 const start=source.indexOf(' return new Promise((resolve,reject)=>{',source.indexOf('const operation=execute||')),end=source.indexOf('\n });});',start);assert.ok(start>0&&end>start);
 const run=Function('spawn','trackPython','stopPython','stopOwnedPythonWithDeadline','setTimeout','clearTimeout','runtime','script','directory','body','process','createClassifierStageCapture','createClassifierImportCapture','createClassifierNumericCapture',source.slice(start,end)+'\n });');
 const body={dosages:[0,1,2],model:{id:'same-model'}},task=run((...args)=>{spawns.push(args);return child;},c=>c,async c=>stops.push(c),stopOwnedPythonWithDeadline,(fn,ms)=>{const id=++serial;timers.set(id,{fn,ms});return id;},id=>timers.delete(id),{exe:'same-python',args:['original-arg']},'same-script','same-dir',body,{env:enabled?{BIOLENS_CLASSIFIER_IMPORT_DIAGNOSTIC:'1'}:{}},()=>assert.fail('stage flag disabled'),createClassifierImportCapture,createClassifierNumericCapture);
 const close=()=>{child.exitCode=0;child.emit('exit',0);child.emit('close',0);};return {child,task,timers,stops,spawns,body,close};
}
test('actual default adapter args/result/input/deadline unchanged; opt-in adds only importtime',async()=>{
 for(const enabled of [false,true]){const f=fixture(enabled);assert.deepEqual(f.spawns[0][1],['original-arg',...(enabled?['-X','importtime']:[]),'-B','same-script','same-dir']);assert.equal([...f.timers.values()][0].ms,30000);assert.equal(f.child.stdin.value,JSON.stringify(f.body));const output={classification:'EUR',classifierConfidence:.8};f.child.stderr.emit('data',row('sklearn',3,9));f.child.stdout.emit('data',JSON.stringify(output));f.close();assert.deepEqual(await f.task,output);assert.equal(f.timers.size,0);}
});
test('actual opt-in timeout attaches sanitized import metadata only AFTER original owned cleanup',async()=>{
 const f=fixture(true);let settled=false;const rejected=assert.rejects(f.task,error=>{assert.match(error.message,/Classifier inference timeout/);assert.match(error.message,/sklearn self=3us cumulative=9us/);assert.equal(error.message.includes('PRIVATE'),false);assert.equal(error.message.includes('self=900'),false);return true;}).then(()=>{settled=true;});f.child.stderr.emit('data','PRIVATE\n'+row('sklearn',3,9));[...f.timers.values()].find(t=>t.ms===30000).fn();for(let i=0;i<12;i++)await Promise.resolve();assert.equal(settled,false);assert.deepEqual(f.stops,[f.child]);assert.ok([...f.timers.values()].some(t=>t.ms===5000));f.child.stderr.emit('data',row('numpy',900,900));f.close();await rejected;assert.equal(f.timers.size,0);
});
