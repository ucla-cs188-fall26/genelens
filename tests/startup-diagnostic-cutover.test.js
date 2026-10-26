import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {startupDiagnosticArgs} from './helpers/startup-diagnostic-args.js';
const read=async name=>{const source=await readFile(new URL(name,import.meta.url),'utf8');return {source,ast:parse(source,{sourceType:'module'})};};
function walk(node){if(!node||typeof node!=='object')return [];return [node,...Object.values(node).flatMap(value=>Array.isArray(value)?value.flatMap(walk):walk(value))];}
const call=(node,name)=>node?.type==='CallExpression'&&node.callee.type==='Identifier'&&node.callee.name===name;
async function actualArgs(environment){
 const {source,ast}=await read('./startup-persistence.test.js'),spawn=walk(ast).find(node=>call(node,'spawn'));
 assert.ok(spawn);const argument=spawn.arguments[1];return Function('startupDiagnosticArgs','process','return ('+source.slice(argument.start,argument.end)+');')(startupDiagnosticArgs,{env:environment});
}
test('actual startup fixture keeps original argv for every nonenabled flag',async()=>{
 for(const flag of [undefined,'0','true',true])assert.deepEqual(await actualArgs({BIOLENS_SERVER_STARTUP_DIAGNOSTIC:flag}),['server/index.js']);
});
test('actual startup fixture opt-in prepends only the tiny early-import observer',async()=>{
 const environment={BIOLENS_SERVER_STARTUP_DIAGNOSTIC:'1',BIOLENS_SERVER_STARTUP_PRELOAD:'1'};
 const actual=await actualArgs(environment);
 assert.deepEqual(actual,['--import',new URL('../server/startup-diagnostic-preload.js',import.meta.url).href,'server/index.js']);
});

test('stage-only diagnostics preserve original child argv and preload requires both exact flags',async()=>{
 for(const preload of [undefined,'0','true',true])assert.deepEqual(await actualArgs({BIOLENS_SERVER_STARTUP_DIAGNOSTIC:'1',BIOLENS_SERVER_STARTUP_PRELOAD:preload}),['server/index.js']);
 for(const stage of [undefined,'0','true',true])assert.deepEqual(await actualArgs({BIOLENS_SERVER_STARTUP_DIAGNOSTIC:stage,BIOLENS_SERVER_STARTUP_PRELOAD:'1'}),['server/index.js']);
});
async function lineageBody(){const {source,ast}=await read('../server/runtime-lineage.js');return ast.program.body.filter(node=>node.type!=='ImportDeclaration').map(node=>source.slice(node.start,node.end)).join('\n');}
test('actual lineage body brackets the original identity computation without changing its value',async()=>{
 const events=[],global={},value=Object.freeze({marker:'SIMULATED unchanged identity'});let calls=0;
 await Object.getPrototypeOf(async function(){}).constructor('buildLineageAsync','markStartupStage','globalThis',await lineageBody())(async()=>{calls++;return value;},(...args)=>events.push(args),global);
 assert.equal(calls,1);assert.equal(global[Symbol.for('biolens.application-lineage')],value);
 assert.deepEqual(events,[['lineage-begin'],['lineage-end']]);
});
test('actual lineage failure remains original failure and cannot emit a completed stage',async()=>{
 const events=[],error=Error('SIMULATED identity failure'),thisBody=await lineageBody();
 await assert.rejects(Object.getPrototypeOf(async function(){}).constructor('buildLineageAsync','markStartupStage','globalThis',thisBody)(async()=>{throw error;},stage=>events.push(stage),{}),failure=>failure===error);
 assert.deepEqual(events,['lineage-begin']);
});
test('actual server still awaits load and interrupted-submission persistence before listening',async()=>{
 const {ast}=await read('../server/index.js'),body=ast.program.body;
 const awaited=name=>body.find(node=>node.type==='ExpressionStatement'&&node.expression.type==='AwaitExpression'&&call(node.expression.argument,name));
 const listen=body.find(node=>node.type==='ExpressionStatement'&&node.expression.type==='CallExpression'&&node.expression.callee.object?.name==='server'&&node.expression.callee.property?.name==='listen');
 assert.ok(awaited('init')&&awaited('recoverRemoteSubmissions')&&listen);assert.ok(awaited('init').start<awaited('recoverRemoteSubmissions').start);assert.ok(awaited('recoverRemoteSubmissions').end<listen.start);
});
test('actual index finite markers surround real work and listening comes from native callback',async()=>{
 const {ast}=await read('../server/index.js'),body=ast.program.body,markers=new Map(body.filter(node=>node.type==='ExpressionStatement'&&call(node.expression,'markStartupStage')).map(node=>[node.expression.arguments[0].value,node]));
 const names=['init-begin','init-end','recovery-begin','recovery-end','listen-request'];
 for(const name of names)assert.ok(markers.has(name),'actual top-level marker '+name);
 for(let index=1;index<names.length;index++)assert.ok(markers.get(names[index-1]).end<markers.get(names[index]).start);
 const awaited=name=>body.find(node=>node.type==='ExpressionStatement'&&node.expression.type==='AwaitExpression'&&call(node.expression.argument,name));
 assert.ok(markers.get('init-begin').end<awaited('init').start&&awaited('init').end<markers.get('init-end').start);
 assert.ok(markers.get('recovery-begin').end<awaited('recoverRemoteSubmissions').start&&awaited('recoverRemoteSubmissions').end<markers.get('recovery-end').start);
 const listen=body.find(node=>node.type==='ExpressionStatement'&&node.expression.callee?.object?.name==='server'&&node.expression.callee?.property?.name==='listen');
 assert.ok(markers.get('listen-request').end<listen.start);
 assert.ok(walk(listen.expression.arguments.at(-1).body).some(node=>call(node,'markStartupStage')&&node.arguments[0].value==='listening'));
});
