import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction,replay} from '../shared/model.js';
import {visibleHistoryDiff} from '../shared/visible-history-diff.js';
import {diffChars} from 'diff';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
function document(){
 const initial=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:100,sequence:'ACGT',source:'SIMULATED'}});
 const events=[{id:'one',revision:1,type:'edit',payload:{start:0,end:1,sequence:'T'}},{id:'two',revision:2,type:'edit',payload:{start:1,end:2,sequence:'G'}}];
 return {initial,events,revision:2,state:replay(initial,events)};
}
test('visible historical comparison uses selected revision rather than current head or local draft',()=>{
 const work=document(),before=structuredClone(work),compare=(fromRevision,historyIndex)=>visibleHistoryDiff({work,sequence:'LOCAL_DRAFT_MUST_NOT_APPEAR',fromRevision,historyIndex,shownPanel:'history'},{replay,diffChars});
 assert.deepEqual(compare(0,1),diffChars('ACGT','TCGT'));
 assert.deepEqual(compare(1,2),diffChars('TCGT','TGGT'));
 assert.deepEqual(compare(2,1),diffChars('TGGT','TCGT'),'baseline may be later than target');
 assert.deepEqual(compare(1,1),diffChars('TCGT','TCGT'));
 assert.deepEqual(work,before,'comparison must not mutate history or working DNA');
});
test('unavailable revision or sequence inputs cannot masquerade as identical empty diff',()=>{
 const work=document(),input={work,sequence:work.state.sequence,fromRevision:0,historyIndex:1,shownPanel:'history'};
 for(const patch of [{historyIndex:3},{historyIndex:-1},{historyIndex:NaN},{fromRevision:-1},{fromRevision:NaN},{work:{...work,events:null}}])assert.equal(visibleHistoryDiff({...input,...patch},{replay,diffChars}),null,'invalid/incomplete comparison is unavailable, not []');
 assert.equal(visibleHistoryDiff(input,{replay:()=>({}),diffChars}),null);
 assert.equal(visibleHistoryDiff(input,{replay:()=>{throw Error('unavailable snapshot');},diffChars}),null);
 const deny=()=>{throw Error('hidden comparison must remain lazy');};assert.deepEqual(visibleHistoryDiff({...input,shownPanel:'explore'},{replay:deny,diffChars:deny}),[]);
});
const require=createRequire(import.meta.url);
const panelSource=await readFile(new URL('../src/WorkspaceHistoryPanel.jsx',import.meta.url),'utf8');
const {parse}=require('@babel/parser'),declaration=parse(panelSource,{sourceType:'module',plugins:['jsx']}).program.body.find(node=>node.type==='ExportDefaultDeclaration').declaration,returned=declaration.body.body.find(node=>node.type==='ReturnStatement').argument;
const captured=panelSource.slice(0,returned.start)+'(globalThis.__historicalComparisonTree=('+panelSource.slice(returned.start,returned.end)+'),null)'+panelSource.slice(returned.end);
const adapted=captured.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,specifier)=>specifier==='react'?`import ${binding} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};`:specifier==='lucide-react'?'const Pause=()=>null,Play=()=>null,Square=()=>null,X=()=>null,ChevronRight=()=>null;':specifier.endsWith('.jsx')?`const ${binding}=()=>null;`:full.replace(specifier,new URL(specifier,new URL('../src/WorkspaceHistoryPanel.jsx',import.meta.url)).href));
const compiled=await transform(adapted+'\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}',{loader:'jsx',format:'esm',jsxFactory:'capture'});
const ActualPanel=(await import('data:text/javascript;base64,'+Buffer.from(compiled.code).toString('base64'))).default;
// Preserve actual React hook execution and this fixture's original symbolic
// JSX/leaf boundary; never manually call the now-stateful function component.
function Panel(props){const existed=Object.hasOwn(globalThis,'__historicalComparisonTree'),prior=globalThis.__historicalComparisonTree;try{renderToStaticMarkup(React.createElement(ActualPanel,props));return globalThis.__historicalComparisonTree;}finally{if(existed)globalThis.__historicalComparisonTree=prior;else delete globalThis.__historicalComparisonTree;}}
function text(node){if(typeof node==='string'||typeof node==='number')return String(node);return node&&typeof node==='object'?(node.children||[]).map(text).join(''):'';}
function nodes(node){return node&&typeof node==='object'?[node,...(node.children||[]).flatMap(nodes)]:[];}
const props={layout:'studio',headRevision:2,historyIndex:1,playing:false,speed:1,readOnly:false,diffFrom:0,events:[],bookmarks:[]};
test('actual history panel names both compared revisions and distinguishes unavailable from identical',()=>{
 let unavailable;assert.doesNotThrow(()=>{unavailable=Panel({...props,diff:null});});assert.match(text(unavailable),/comparison unavailable/i);assert.doesNotMatch(text(unavailable),/No sequence changes/);
 const changed=Panel({...props,diff:diffChars('ACGT','TCGT')});assert.match(text(changed),/historical revision 1.*revision 0/i);assert.doesNotMatch(text(changed),/acknowledged working sequence|local draft/i);
 const identical=Panel({...props,diff:[]});assert.match(text(identical),/No sequence changes/);assert.match(text(identical),/historical revision 1.*revision 0/i);
});
test('comparison feedback preserves live target distinctions and historical restore permission',()=>{
 let restores=0;const onRestore=()=>{restores++;};
 const historical=Panel({...props,diff:[],onRestore});
 const restore=nodes(historical).find(node=>node.type==='button'&&text(node)==='Restore this version');
 assert.equal(restore.props.disabled,false);assert.equal(restores,0,'rendering comparison must not restore');restore.props.onClick();assert.equal(restores,1);
 for(const patch of [{historyIndex:null},{readOnly:true}])assert.equal(nodes(Panel({...props,...patch,diff:[],onRestore})).find(node=>node.type==='button'&&text(node)==='Restore this version').props.disabled,true);
 assert.match(text(Panel({...props,historyIndex:null,historyTargetIsDraft:false,diff:[]})),/acknowledged working sequence at revision 2.*revision 0/i);
 assert.match(text(Panel({...props,historyIndex:null,historyTargetIsDraft:true,diff:[]})),/intended local draft \(not yet acknowledged\).*revision 0/i);
});
