import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');let declaration;
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='FunctionDeclaration'&&node.id?.name==='openTutorial')declaration=node;for(const [key,value]of Object.entries(node))if(key!=='loc'){if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}}
walk(parse(source,{sourceType:'module',plugins:['jsx']}));assert.ok(declaration,'actual App opener declaration prerequisite');
function fixture(){let open=false,currentOwner='a',focuses=0;const queued=[],doc={querySelector:()=>open?{focus(){focuses++;}}:null};const invoke=Function('setTutorialCollapsed','setTutorialOpen','requestAnimationFrame','document',source.slice(declaration.start,declaration.end)+';return openTutorial;')(()=>{},value=>open=value,fn=>queued.push(fn),doc);return {invoke,queued,close:()=>open=false,replace:()=>{currentOwner='b';open=true;},get owner(){return currentOwner;},get focuses(){return focuses;}};}
test('actual queued opener never focuses a later guide after explicit close/reopen',()=>{const f=fixture();f.invoke();f.close();f.invoke();f.queued[0]();assert.equal(f.focuses,0,'retired initial opener cannot focus the reopened guide');});
test('actual queued opener never focuses replacement account guide',()=>{const f=fixture();f.invoke();f.replace();assert.equal(f.owner,'b');f.queued[0]();assert.equal(f.focuses,0,'old account opener cannot borrow replacement selector');});
test('actual current explicit opener remains deliberate and focuses once',()=>{const f=fixture();f.invoke();f.queued[0]();assert.equal(f.focuses,1);});
