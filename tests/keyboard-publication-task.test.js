import test from 'node:test';
import assert from 'node:assert/strict';
import {createKeyboardPublicationTask} from '../src/keyboard-publication-task.js';
async function fixture(run,{message=false,fallback=false,postFailure=false}={}){
 const old={scheduler:globalThis.scheduler,window:globalThis.window,MessageChannel:globalThis.MessageChannel,reportError:globalThis.reportError},frames=new Map(),tasks=[],channels=[],calls=[],errors=[];let next=0;
 globalThis.window=message?{}:undefined;globalThis.reportError=error=>errors.push(error);
 globalThis.scheduler=!message&&!fallback?{postTask(callback,options){assert.equal(options.priority,'user-blocking');if(postFailure)throw Error('Controlled unavailable task API');const task={callback,options};tasks.push(task);return new Promise((resolve,reject)=>{task.run=()=>{try{resolve(callback());}catch(error){reject(error);}};options.signal.addEventListener('abort',()=>{callback();reject(new DOMException('Canceled task','AbortError'));},{once:true});});}}:undefined;
 globalThis.MessageChannel=message?class{constructor(){const record={onClose:null};this.port1={onmessage:null,onmessageerror:null,close(){record.onClose?.();}};this.port2={postMessage:()=>{record.callback=this.port1.onmessage;record.onClose=record.callback;tasks.push({run:()=>record.callback()});},close(){record.onClose?.();}};channels.push(this);}}:undefined;
 const queue=createKeyboardPublicationTask({scheduleFrame:callback=>{frames.set(++next,callback);return next;},cancelFrame:id=>{const callback=frames.get(id);frames.delete(id);callback?.();}}),frame=()=>{const ready=[...frames];for(const [id,callback]of ready){if(frames.delete(id))callback();}};
 try{await run({queue,frames,tasks,calls,channels,errors,frame});}finally{queue.dispose();await Promise.resolve();for(const [key,value]of Object.entries(old)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}
for(const message of [false,true])test('deferred '+(message?'MessageChannel':'user-blocking')+' publication is once per frame with exact successor isolation',()=>fixture(async f=>{
 const a=f.queue.request(()=>f.calls.push('A'));assert.deepEqual(f.calls,[],'never synchronous leading flush');assert.equal(f.tasks.length,1);f.tasks[0].run();if(!message)assert.equal(f.tasks[0].options.signal.aborted,false,'normal executing task must not self-abort inherited continuations');assert.deepEqual(f.calls,['A']);assert.equal(f.frames.size,1);
 const b=f.queue.request(()=>f.calls.push('B')),c=f.queue.request(()=>f.calls.push('C'));f.queue.cancel(b);assert.equal(f.tasks.length,1,'closed frame gate retains one latest pending cell');f.tasks[0].run();assert.deepEqual(f.calls,['A'],'old delivered task cannot run twice or invoke successor');f.frame();assert.equal(f.tasks.length,2);f.tasks[1].run();assert.deepEqual(f.calls,['A','C']);f.queue.cancel(a);f.queue.cancel(c);assert.equal(f.frames.size,1);f.frame();assert.equal(f.tasks.length,2);
},{message}));
for(const message of [false,true])test('cancel severs raw callback before abort/port-close reentrancy and never cancels future work '+message,()=>fixture(async f=>{
 const old=f.queue.request(()=>f.calls.push('retired'));f.queue.cancel(old);assert.deepEqual(f.calls,[]);const next=f.queue.request(()=>f.calls.push('next'));f.queue.cancel(old);f.tasks[0].run();assert.deepEqual(f.calls,[]);f.tasks[1].run();assert.deepEqual(f.calls,['next']);f.queue.dispose();f.queue.cancel(next);f.tasks[1].run();f.frame();assert.deepEqual(f.calls,['next']);assert.equal(f.queue.request(()=>f.calls.push('late')),null);
},{message}));
test('a reentrant request during owned publication waits for next frame gate',()=>fixture(async f=>{
 f.queue.request(()=>{f.calls.push('first');f.queue.request(()=>f.calls.push('second'));});f.tasks[0].run();assert.deepEqual(f.calls,['first']);assert.equal(f.tasks.length,1);f.frame();f.tasks[1].run();assert.deepEqual(f.calls,['first','second']);
}));
for(const postFailure of [false,true])test('original RAF fallback remains cancellable and adds no extra frame gate '+postFailure,()=>fixture(async f=>{
 const old=f.queue.request(()=>f.calls.push('old'));f.queue.cancel(old);assert.deepEqual(f.calls,[]);f.queue.request(()=>f.calls.push('one'));f.frame();assert.deepEqual(f.calls,['one']);assert.equal(f.frames.size,0);f.queue.request(()=>f.calls.push('two'));f.frame();assert.deepEqual(f.calls,['one','two']);
},{fallback:!postFailure,postFailure}));

test('native task callback errors reach browser reporting exactly once without replay',()=>fixture(async f=>{
 const error=Error('Original owned commit failure');f.queue.request(()=>{f.calls.push('issued');throw error;});f.tasks[0].run();await Promise.resolve();assert.deepEqual(f.calls,['issued']);assert.deepEqual(f.errors,[error]);assert.equal(f.tasks[0].options.signal.aborted,false);f.tasks[0].run();f.frame();assert.deepEqual(f.calls,['issued']);assert.deepEqual(f.errors,[error]);
}));

test('normal MessageChannel delivery cannot invoke raw callback after reentrant disposal',()=>fixture(async f=>{
 f.queue.request(()=>f.calls.push('stale'));f.channels[0].port1.close=()=>f.queue.dispose();f.tasks[0].run();assert.deepEqual(f.calls,[]);assert.equal(f.frames.size,0);
},{message:true}));

test('MessageChannel close-time successor is frame-gated before external cleanup runs',()=>fixture(async f=>{
 f.queue.request(()=>f.calls.push('A'));let requested=false;f.channels[0].port1.close=()=>{if(!requested){requested=true;f.queue.request(()=>f.calls.push('B'));}};f.tasks[0].run();assert.deepEqual(f.calls,['A']);assert.equal(f.tasks.length,1,'cleanup cannot enqueue another publication before the frame gate');f.frame();assert.equal(f.tasks.length,2);f.tasks[1].run();assert.deepEqual(f.calls,['A','B']);
},{message:true}));

test('replacement installs its cell before old cleanup so a reentrant newer intent wins',()=>fixture(async f=>{
 const old=f.queue.request(()=>f.calls.push('A'));let once=true;f.channels[0].port1.close=()=>{if(once){once=false;f.queue.request(()=>f.calls.push('D'));}};const replaced=f.queue.request(()=>f.calls.push('C'));f.queue.cancel(old);f.queue.cancel(replaced);assert.equal(f.tasks.length,2,'only the actually latest replacement owns a task');f.tasks[0].run();f.tasks[1].run();assert.deepEqual(f.calls,['D']);
},{message:true}));
