// Actual App search effect/submit/JSX + actual mounted GenomeSearch. Only native
// DOM hosts, debounce clock delivery and API/navigation boundaries controlled.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {locationPreview,locationPreviewIssue} from '../shared/location-preview.js';
import {workspaceLocationContext} from '../shared/workspace-location-context.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(app,{sourceType:'module',plugins:['jsx']}),effects=[],submits=[],elements=[],declarations=new Map(),names=['search','matches','searching','suggestionIndex','searchComposing','searchOutcome','searchEpoch','searchComposition'];
function visit(node){if(!node||typeof node!=='object')return;
 if(node.type==='ExpressionStatement'&&node.expression?.callee?.name==='useEffect'&&app.slice(node.start,node.end).includes('const epoch=++searchEpoch.current'))effects.push(node);
 if(node.type==='FunctionDeclaration'&&node.id?.name==='searchGenome')submits.push(node);
 if(node.type==='JSXElement'&&node.openingElement.name?.name==='GenomeSearch')elements.push(node);
 if(node.type==='VariableDeclarator'){const name=node.id?.type==='ArrayPattern'?node.id.elements[0]?.name:node.id?.name;if(names.includes(name)){assert.equal(declarations.has(name),false,'unique actual search declaration '+name);declarations.set(name,node);}}
 for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);
}visit(ast);
assert.equal(effects.length,1);assert.equal(submits.length,1);assert.equal(elements.length,1);
for(const name of names)assert.ok(declarations.has(name),'actual App declares '+name);
const slice=node=>app.slice(node.start,node.end),content=x=>typeof x==='string'||typeof x==='number'?String(x):Array.isArray(x)?x.map(content).join(''):content(x?.children||[]);
async function fixture(run){
 const key='__searchEmptyFixture',previous=globalThis[key],priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,host=createMountedNativeHost(),reads=[],errors=[],navigations=[],timers=new Map();let tick=0,root;
 const env={React,locationPreview,locationPreviewIssue,workspaceLocationContext,create:host.create,api:path=>new Promise((resolve,reject)=>reads.push({path,resolve,reject})),fail:error=>errors.push(error),navigate:value=>navigations.push(value),setTimeout:fn=>{const id=++tick;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)};globalThis[key]=env;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  const url=new URL('../src/GenomeSearch.jsx',import.meta.url);let source=await readFile(url,'utf8');source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>path==='lucide-react'?'const Search=()=>null,Loader2=()=>null;':`import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`);
  source=source.replace('export default function GenomeSearch','function GenomeSearch');
  source+=`\nconst {locationPreview,locationPreviewIssue,workspaceLocationContext,create,api,fail,navigate,setTimeout,clearTimeout}=globalThis.${key};const {useState,useEffect}=React;
 export function Mounted({assembly='SIMULATED',metadata=null,workingState=null}){
 const state=workingState||{genome:assembly,chrom:'chr1',browsingReference:true},shownView={center:50,span:100},activeStrand='+',sceneLevel='sequence',historyIndex=null,chromosomes=React.useMemo(()=>metadata||[{name:'chr1',size:1000}],[metadata]),chromosomeAssembly=assembly;
 ${names.map(name=>'const '+slice(declarations.get(name))+';').join('\n')}
 // Ref-only presentation dependency of the actual sole Search JSX. The full
 // App/controller ownership is exercised by workspace-context-menu-app-mounted.
 const contextMenuActions={searchRef:useRef(null)};
 const decode=value=>String(value??'');
 ${slice(effects[0])}\n${slice(submits[0])}
 return (${slice(elements[0])});}`;
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'create'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#search-empty-'+(++serial));
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});let props={};const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));};await render({});
  const all=()=>host.snapshot().children,input=()=>all().find(n=>n.type==='input'),form=()=>all().find(n=>n.type==='form'),text=()=>all().map(content).join(' ').replace(/\s+/g,' ').trim();await act(async()=>input().props.onChange({target:{value:'NO_SUCH_SIMULATED_GENE'}}));
  await run({reads,errors,navigations,input,form,text,render,all,flush:async()=>act(async()=>{const queued=[...timers.values()];timers.clear();queued.forEach(fn=>fn());}),settle:async(index,value,reject=false)=>act(async()=>reads[index][reject?'reject':'resolve'](value))});
 }finally{if(root)await act(async()=>root.unmount());if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
}
test('debounced successful empty search exposes exact query and assembly without claiming biological absence',()=>fixture(async f=>{
 assert.equal(f.reads.length,0);await f.flush();assert.equal(f.reads.length,1);assert.match(f.reads[0].path,/SIMULATED\/search\?q=NO_SUCH_SIMULATED_GENE/);assert.doesNotMatch(f.text(),/No matches/i);await f.settle(0,[]);assert.deepEqual(f.errors,[]);assert.deepEqual(f.navigations,[]);
 assert.match(f.text(),/No matches/i,'successful empty search must not silently return to unchanged input');assert.match(f.text(),/NO_SUCH_SIMULATED_GENE/);assert.match(f.text(),/SIMULATED/);
}));
test('explicit Search successful empty read has scoped feedback and existing command can retry',()=>fixture(async f=>{
 let pending;await act(async()=>{pending=f.form().props.onSubmit({preventDefault(){}});});assert.equal(f.reads.length,1);await f.settle(0,[]);await act(async()=>{await pending;});assert.deepEqual(f.navigations,[]);assert.match(f.text(),/No matches/i);assert.match(f.text(),/NO_SUCH_SIMULATED_GENE/);assert.match(f.text(),/SIMULATED/);
 await act(async()=>{pending=f.form().props.onSubmit({preventDefault(){}});});assert.equal(f.reads.length,2);await f.settle(1,[]);await act(async()=>{await pending;});assert.deepEqual(f.navigations,[]);
}));
test('retired query results cannot publish and actual composition guard prevents submit',()=>fixture(async f=>{
 await f.flush();await act(async()=>f.input().props.onChange({target:{value:'CURRENT_QUERY'}}));await f.flush();assert.equal(f.reads.length,2);await f.settle(0,[{name:'RETIRED',chrom:'chr1',start:1,end:2,description:'retired'}]);assert.doesNotMatch(f.text(),/RETIRED/);await f.settle(1,[]);
 await act(async()=>f.input().props.onCompositionStart());await act(async()=>{await f.form().props.onSubmit({preventDefault(){},nativeEvent:{isComposing:true}});});assert.equal(f.reads.length,2);assert.deepEqual(f.navigations,[]);
}));
test('obsolete debounce delivered after explicit submit settles cannot strand the search spinner',()=>fixture(async f=>{
 let pending;await act(async()=>{pending=f.form().props.onSubmit({preventDefault(){}});});assert.equal(f.reads.length,1);await f.settle(0,[]);await act(async()=>{await pending;});const searchButton=()=>f.all().find(n=>n.type==='button'&&n.props['aria-label']==='Search');assert.equal(searchButton().props.disabled,false,'explicit submit completed');
 await f.flush();for(let index=1;index<f.reads.length;index++)await f.settle(index,[]);assert.equal(searchButton().props.disabled,false,'retired debounce must not leave pending presentation after every delivered read settled');assert.deepEqual(f.navigations,[]);
}));
test('pending and failed search are local, scoped and recover through existing Search command',()=>fixture(async f=>{
 await f.flush();assert.match(f.text(),/Searching for/);assert.doesNotMatch(f.text(),/No matches/);await f.settle(0,Error('SIMULATED search unavailable'),true);assert.match(f.text(),/Search unavailable/);assert.match(f.text(),/SIMULATED search unavailable/);assert.doesNotMatch(f.text(),/No matches/);assert.deepEqual(f.errors,['SIMULATED search unavailable']);
 let pending;await act(async()=>{pending=f.form().props.onSubmit({preventDefault(){}});});assert.match(f.text(),/Searching for/);assert.doesNotMatch(f.text(),/Search unavailable/);await f.settle(1,[]);await act(async()=>{await pending;});assert.match(f.text(),/No matches/);assert.deepEqual(f.navigations,[]);
}));
test('assembly, Escape, composition and local coordinate preview clear retired empty feedback',()=>fixture(async f=>{
 await f.flush();await f.settle(0,[]);assert.match(f.text(),/No matches/);await f.render({assembly:'OTHER_SIMULATED'});assert.doesNotMatch(f.text(),/No matches/);await f.flush();await f.settle(1,[]);assert.match(f.text(),/OTHER_SIMULATED/);
 await act(async()=>f.input().props.onKeyDown({key:'Escape',nativeEvent:{isComposing:false,keyCode:0},stopPropagation(){}}));assert.doesNotMatch(f.text(),/No matches/);
 await act(async()=>f.input().props.onCompositionStart());assert.doesNotMatch(f.text(),/No matches/);await act(async()=>f.input().props.onCompositionEnd({currentTarget:{value:'chr1:10-20'}}));assert.equal(f.reads.length,2,'local preview does not query API');assert.doesNotMatch(f.text(),/No matches/);assert.ok(f.all().some(n=>n.props.role==='option'));assert.deepEqual(f.navigations,[]);
}));
test('successful suggestions preserve real ArrowDown and Enter selected-record navigation without empty state',()=>fixture(async f=>{
 const record={name:'SIMULATED_GENE',chrom:'chr1',start:10,end:30,description:'SIMULATED control',source:'controlled search receipt'};await f.flush();await f.settle(0,[record]);assert.doesNotMatch(f.text(),/No matches|Searching for|Search unavailable/);assert.ok(f.all().some(n=>n.props.role==='option'));
 await act(async()=>f.input().props.onKeyDown({key:'ArrowDown',nativeEvent:{isComposing:false,keyCode:0},preventDefault(){}}));await act(async()=>{await f.form().props.onSubmit({preventDefault(){}});});assert.deepEqual(f.navigations,[record]);assert.equal(f.reads.length,1,'selected suggestion bypasses a new search GET');
}));
test('ArrowUp from no active suggestion selects the final record and wraps consistently',()=>fixture(async f=>{
 const records=Array.from({length:5},(_,i)=>({name:`GENE_${i}`,chrom:'chr1',start:i*10,end:i*10+5,description:'controlled keyboard fixture'}));
 await f.flush();await f.settle(0,records);
 const press=async key=>act(async()=>f.input().props.onKeyDown({key,nativeEvent:{isComposing:false,keyCode:0},preventDefault(){}}));
 const active=()=>f.input().props['aria-activedescendant'];
 await press('ArrowUp');assert.equal(active(),'genome-suggestion-4');
 await press('ArrowDown');assert.equal(active(),'genome-suggestion-0');
 await press('ArrowUp');assert.equal(active(),'genome-suggestion-4');
 await act(async()=>{await f.form().props.onSubmit({preventDefault(){}});});
 assert.deepEqual(f.navigations,[records[4]]);assert.equal(f.reads.length,1);
}));
for(const query of ['chr1:0-20','chr1:20-10','chr1:1-1001'])for(const route of ['preview','submit'])test(`known coordinate ${query} has local validation feedback through ${route}`,()=>fixture(async f=>{
 await act(async()=>f.input().props.onChange({target:{value:query}}));
 if(route==='submit')await act(async()=>{await f.form().props.onSubmit({preventDefault(){}});});
 await f.flush();assert.equal(f.reads.length,0,'known invalid bounds never delegate to a search service');assert.deepEqual(f.navigations,[]);assert.deepEqual(f.errors,[]);assert.equal(f.all().filter(n=>n.props.role==='option').length,0);
 assert.match(f.text(),/Invalid.*coordinate|coordinate.*invalid/i,'recognized invalid interval needs validation feedback, not silent empty suggestions');assert.ok(f.text().includes(query),'identify exact rejected displayed query');assert.match(f.text(),/SIMULATED/);assert.match(f.text(),/1.*1,?000/,'show locally known valid displayed bounds');assert.doesNotMatch(f.text(),/No matches|biological absence|Search unavailable/);
}));
test('valid local displayed interval retains exact half-open suggestion and ordinary explicit navigation',()=>fixture(async f=>{
 await act(async()=>f.input().props.onChange({target:{value:'chr1:10-20'}}));await f.flush();const option=()=>f.all().find(n=>n.props.role==='option');assert.ok(option());assert.match(content(option()),/chr1:10.*20/);assert.equal(f.reads.length,0);assert.deepEqual(f.navigations,[]);
 await act(async()=>{await f.form().props.onSubmit({preventDefault(){}});});assert.equal(f.reads.length,0);assert.deepEqual(f.navigations,[],'preview submit does not invent automatic navigation');assert.doesNotMatch(f.text(),/Invalid.*coordinate|No matches|Search unavailable/);
 await act(async()=>option().props.onClick());assert.equal(f.navigations.length,1);assert.deepEqual({chrom:f.navigations[0].chrom,start:f.navigations[0].start,end:f.navigations[0].end},{chrom:'chr1',start:9,end:20});assert.equal(f.navigations[0].source,'Local coordinate preview');
}));
for(const [label,size]of[['missing',undefined],['NaN',NaN]])test(`invalid zero-start with ${label} size renders generic coordinate guidance without guessed bounds`,()=>fixture(async f=>{
 await f.render({metadata:[{name:'chr1',size}]});await act(async()=>f.input().props.onChange({target:{value:'chr1:0-20'}}));await act(async()=>{await f.form().props.onSubmit({preventDefault(){}});});await f.flush();
 assert.equal(f.reads.length,0);assert.deepEqual(f.navigations,[]);assert.deepEqual(f.errors,[]);assert.match(f.text(),/Invalid coordinates/);assert.match(f.text(),/chr1:0-20/);assert.match(f.text(),/SIMULATED/);assert.match(f.text(),/start at least 1 and no greater than end/);assert.doesNotMatch(f.text(),/within chr1:1|undefined|NaN|No matches|Search unavailable/);
}));

test('actual custom interval guidance and local navigation preserve a nonzero working origin',()=>fixture(async f=>{
 const state={genome:'custom',chrom:'SIMULATED-tiny',start:100,sequence:'AACCGGTTAACC',browsingReference:false};await f.render({assembly:'custom',workingState:state});
 await act(async()=>f.input().props.onChange({target:{value:'SIMULATED-tiny:1-6'}}));await f.flush();
 assert.equal(f.reads.length,0);assert.match(f.text(),/within SIMULATED-tiny:101.*112/);assert.match(f.text(),/start at least 101/);assert.deepEqual(f.navigations,[]);
 await act(async()=>{await f.form().props.onSubmit({preventDefault(){}});});assert.equal(f.reads.length,0);
 await act(async()=>f.input().props.onChange({target:{value:'SIMULATED-tiny:101-106'}}));await f.flush();const option=f.all().find(n=>n.props.role==='option');assert.ok(option);assert.match(content(option),/SIMULATED-tiny:101.*106/);assert.doesNotMatch(f.text(),/Invalid coordinates|Search unavailable/);
 await act(async()=>option.props.onClick());assert.deepEqual(f.navigations.map(({chrom,start,end})=>({chrom,start,end})),[{chrom:'SIMULATED-tiny',start:100,end:106}]);assert.equal(f.reads.length,0);
}));

for(const route of ['preview','submit'])test('custom gene query gives local unsupported guidance without an unsupported server request: '+route,()=>fixture(async f=>{
 const state={genome:'custom',chrom:'SIMULATED-tiny',start:100,sequence:'AACCGGTTAACC',browsingReference:false};await f.render({assembly:'custom',workingState:state});
 await act(async()=>f.input().props.onChange({target:{value:'TP53'}}));
 let submitted;if(route==='submit')await act(async()=>{submitted=f.form().props.onSubmit({preventDefault(){}});submitted?.catch(()=>{});});
 await f.flush();assert.equal(f.reads.length,0);if(submitted)await act(async()=>{await submitted;});assert.equal(f.input().props.value,'TP53');assert.deepEqual(f.errors,[]);assert.deepEqual(f.navigations,[]);
 assert.match(f.text(),/Gene-name lookup is unavailable for this custom sequence/);assert.match(f.text(),/SIMULATED-tiny/);assert.match(f.text(),/101.*112/);assert.doesNotMatch(f.text(),/No matches|biological absence|Searching for/);
}));
