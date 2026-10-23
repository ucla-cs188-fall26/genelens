import test from 'node:test';
import assert from 'node:assert/strict';
import {activityFocusComposed} from './helpers/activity-focus-composed.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';

const open=f=>f.find('button','Open original SIMULATED model one'),heading=f=>f.find('h2','Live workspace original job observation'),listHeading=f=>f.find('h2','Live workspace activity');
const same=(actual,expected)=>assert.ok(actual===expected,'literal native node identity matches');
function ready(f,id='SIMULATED-one'){assert.ok(f.section('Original Activity record')?.isConnected,'actual inspector section/ref host attached');assert.ok(heading(f)?.isConnected,'actual child heading attached');assert.ok(f.nodes.some(node=>node.tagName==='PRE'&&String(node.props.children).includes(id)),'actual inspector hook captured original record before focus oracle');}

test('actual row invocation passes literal native currentTarget alongside unchanged original identity',async()=>{
 const received=[];
 await activityFocusComposed(async f=>{
 const invoker=open(f);assert.ok(invoker?.isConnected);await f.click(invoker);assert.deepEqual(f.reads,[]);assert.equal(received[0].selection.id,'SIMULATED-one');same(received[0].metadata?.invoker,invoker);
 },{component:'ActivityPanel',props:{onOpenOriginal(selection,metadata){received.push({selection,metadata});}}});
});

test('real composed inspection reaches child record and heading, then focuses once per explicit selection, not monitor update',()=>activityFocusComposed(async f=>{
 assert.equal(f.focuses.length,0);const invoker=open(f);await f.click(invoker);ready(f);same(f.document.activeElement,heading(f));assert.deepEqual(f.focuses.at(-1).options,{preventScroll:true});const count=f.focuses.length;
 await f.refresh({models:[{id:'SIMULATED-one',baseModel:'SIMULATED model one',status:'complete',observation:'SIMULATED-new-observation'}]});assert.equal(f.focuses.length,count);await f.click(open(f));ready(f);assert.equal(f.focuses.length,count+1);assert.ok(f.nodes.some(node=>node.tagName==='PRE'&&String(node.props.children).includes('SIMULATED-new-observation')));assert.deepEqual(f.reads,[]);
}));

test('explicit close returns to literal current visible invoker after real inspector removal',()=>activityFocusComposed(async f=>{
 const invoker=open(f);await f.click(invoker);ready(f);await f.click(f.find('button','Close original record'));assert.equal(f.section('Original Activity record'),undefined);same(f.document.activeElement,invoker);assert.deepEqual(f.focuses.at(-1).options,{preventScroll:true});
}));

for(const reason of ['removed','hidden','disabled'])test(`invalid ${reason} invoker returns to local Activity heading only`,()=>activityFocusComposed(async f=>{
 const invoker=open(f);await f.click(invoker);ready(f);if(reason==='removed')await f.refresh({models:[]});else if(reason==='hidden')invoker.hiddenForTest=true;else invoker.disabledForTest=true;
 const count=f.focuses.length;await f.click(f.find('button','Close original record'));same(f.document.activeElement,listHeading(f));assert.equal(f.focuses.length,count+1);assert.ok(f.focuses.at(-1).node!==invoker);
}));

test('retained close from prior original cannot clear or refocus a newer original selection',()=>activityFocusComposed(async f=>{
 await f.click(open(f));ready(f);const oldClose=f.find('button','Close original record').props.onClick;await f.click(f.find('button','Open original SIMULATED model two'));ready(f,'SIMULATED-two');const count=f.focuses.length;await f.act(async()=>oldClose());ready(f,'SIMULATED-two');assert.equal(f.focuses.length,count);
}));

test('source/session owner replacement and unmount cannot restore focus from old inspector',()=>activityFocusComposed(async f=>{
 await f.click(open(f));ready(f);const oldClose=f.find('button','Close original record').props.onClick;await f.render({scopeOwner:{},sessionToken:{}});const external={isConnected:true};f.document.activeElement=external;const count=f.focuses.length;await f.act(async()=>oldClose());assert.equal(f.document.activeElement,external);assert.equal(f.focuses.length,count);await f.unmount();await oldClose();assert.equal(f.focuses.length,count);
}));

test('real pending original GET focuses existing title once; ready arrival does not refocus',()=>activityFocusComposed(async f=>{
 const record={id:'SIMULATED-run',workspaceId:'SIMULATED-work',userId:'a',action:'SIMULATED analysis',provider:'SIMULATED',status:'complete'};
 await f.refresh({computations:[record]});const held=f.holdOriginal();await f.click(f.find('button','Open original SIMULATED analysis'));
 assert.ok(f.section('Original Activity record')?.isConnected);same(f.document.activeElement,heading(f));assert.equal(f.reads.length,1);assert.equal(f.reads[0].method,'GET');assert.ok(f.reads[0].url.endsWith('/computation-runs/SIMULATED-run'));
 const count=f.focuses.length;const external={isConnected:true};f.document.activeElement=external;
 await f.act(async()=>held.resolve({...record,output:{value:'SIMULATED recorded output'}}));ready(f,'SIMULATED-run');assert.equal(f.focuses.length,count);same(f.document.activeElement,external);
}));

test('StrictMode composed real refs focus once per explicit token and close returns once',()=>activityFocusComposed(async f=>{
 const invoker=open(f);await f.click(invoker);ready(f);assert.equal(f.focuses.length,1);same(f.document.activeElement,heading(f));await f.render({});assert.equal(f.focuses.length,1);
 await f.click(f.find('button','Close original record'));assert.equal(f.focuses.length,2);same(f.document.activeElement,invoker);
},{strict:true}));

for(const field of ['scopeOwner','sessionToken','readOnly','historical'])test(`${field} ABA cannot restore a retired original close or focus intent`,()=>activityFocusComposed(async f=>{
 await f.click(open(f));ready(f);const oldClose=f.find('button','Close original record').props.onClick,count=f.focuses.length;
 const original=field==='readOnly'||field==='historical'?false:{};await f.render({[field]:original});
 await f.render({[field]:typeof original==='boolean'?!original:{}});await f.render({[field]:original});
 const external={isConnected:true};f.document.activeElement=external;await f.act(async()=>oldClose());assert.equal(f.section('Original Activity record'),undefined);assert.equal(f.focuses.length,count);same(f.document.activeElement,external);
}));

test('revoked synchronous outer authority and actor ABA deny retained close focus',()=>activityFocusComposed(async f=>{
 let current=true;await f.render({isCurrent:()=>current});await f.click(open(f));ready(f);const oldClose=f.find('button','Close original record').props.onClick,count=f.focuses.length;
 const external={isConnected:true};f.document.activeElement=external;current=false;await f.act(async()=>oldClose());ready(f);assert.equal(f.focuses.length,count);same(f.document.activeElement,external);
 await f.act(async()=>{activateWorkspaceFieldActor('b');activateWorkspaceFieldActor('a');});current=true;await f.act(async()=>oldClose());assert.equal(f.focuses.length,count);same(f.document.activeElement,external);
}));

test('connected but foreign invoker is not a focus-return authority',()=>activityFocusComposed(async f=>{
 const invoker=open(f);await f.click(invoker);ready(f);invoker.parentElement=null;
 await f.click(f.find('button','Close original record'));same(f.document.activeElement,listHeading(f));
}));
