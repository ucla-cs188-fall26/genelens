import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const require=createRequire(import.meta.url),file=new URL('../src/NanoporePreparation.jsx',import.meta.url);
let source=await readFile(file,'utf8');
source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
 const href=path.startsWith('.')?new URL(path,file).href:pathToFileURL(require.resolve(path)).href;
 if(path.endsWith('/nanopore-preparation-fields.js'))return `import * as nanoActual from ${JSON.stringify(href)};const ${binding}={...nanoActual,readNanoporePreparation:(...args)=>{globalThis.__nanoPreparationBuilds++;return nanoActual.readNanoporePreparation(...args);}};`;
 return `import ${binding} from ${JSON.stringify(href)};`;
})
 .replace('return <section','capture(<section').replace(/<\/section>;\r?\n}/,'</section>);return null;\n}');
const {code}=await transform(`let capture;export function setup(fn){capture=fn;}\n${source}`,{loader:'jsx',format:'esm'}),module=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const original='{ "config":{"genome_size":100,"prefix":800,"seed":null},"hypotheses":[{"kind":"reference","start":0,"end":0},{"kind":"deletion","start":10,"end":20,"prior":0.3},{"kind":"inversion","start":40,"end":50,"prior":0.2,"unknown":900719925474099312345}],"truth":2,"policy":"sv_information","vendor":{"x":1,"x":2} }';
async function fixture(run,{input=original}={}){
 const actor=createVerifiedToolActor('nano-user'),oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT,oldBuilds=globalThis.__nanoPreparationBuilds,changes=[],exports=[];globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.__nanoPreparationBuilds=0;
 let tree,guard;module.setup(value=>{tree=value;});
 let props={input,owner:{},sourceContext:{actorId:'nano-user',workspaceId:'w',kind:'nanopore',strand:'+'},onExport:value=>exports.push(value),registerPreparationGuard:read=>{guard=read;return()=>{if(guard===read)guard=null;};}};
 const canvas={width:20,height:20},root=createRoot(canvas);
 props.onChange=text=>{changes.push(text);props={...props,input:text};root.render(React.createElement(module.default,props));return true;};
 const nodes=()=>{const out=[];function visit(n){if(!n||typeof n!=='object')return;out.push(n);for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(tree);return out;};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(module.default,props)));};
 const action=value=>nodes().find(n=>n.props?.['data-nanopore-action']===value),field=key=>nodes().find(n=>n.props?.['data-nanopore-field']===key);
 const key=(name,id)=>{const node=field(id);return {key:name,target:node,currentTarget:node,preventDefault(){},stopPropagation(){}};};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({original:input,changes,exports,nodes,render,action,field,key,activate:actor.activate,revoke:()=>activateWorkspaceFieldActor(null),get props(){return props;},get guard(){return guard;},get builds(){return globalThis.__nanoPreparationBuilds;}});}
 finally{await act(async()=>root.unmount());actor.retire();if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;if(oldBuilds===undefined)delete globalThis.__nanoPreparationBuilds;else globalThis.__nanoPreparationBuilds=oldBuilds;}
}
test('actual nanopore config retains partial draft, fractional prefix and raw unknowns without default seed',()=>fixture(async f=>{
 assert.equal(f.guard().status,'ready');assert.equal(f.field('seed').props.readOnly,true);
 await act(async()=>{f.field('prefix').props.onChange({target:{value:'1e-'}});assert.equal(f.guard().status,'blocked');});assert.deepEqual(f.changes,[]);
 await act(async()=>f.field('prefix').props.onKeyDown(f.key('Escape','prefix')));assert.equal(f.field('prefix').props.value,'800');assert.equal(f.guard().status,'ready');
 await act(async()=>f.field('prefix').props.onChange({target:{value:'800.5'}}));await act(async()=>f.field('prefix').props.onKeyDown(f.key('Enter','prefix')));
 assert.equal(f.changes.at(-1),f.original.replace('"prefix":800','"prefix":800.5'));assert.equal(JSON.parse(f.changes.at(-1)).config.seed,null);
}));
test('actual nanopore row target edits convert once and detail callbacks retire without borrowing another row',()=>fixture(async f=>{
 await act(async()=>f.action('edit:0').props.onClick());assert.equal(f.field('$target:0').props.value,'boundary:0');
 const oldPrior=f.field('$hyp:0:prior').props.onChange;await act(async()=>f.action('edit:1').props.onClick());await act(async()=>oldPrior({target:{value:'999'}}));assert.deepEqual(f.changes,[]);
 await act(async()=>f.field('$target:1').props.onChange({target:{value:'3-5'}}));await act(async()=>f.field('$target:1').props.onKeyDown(f.key('Enter','$target:1')));
 const row=JSON.parse(f.changes.at(-1)).hypotheses[1];assert.equal(row.start,2);assert.equal(row.end,5);assert.equal(row.kind,'deletion');assert.equal(JSON.parse(f.changes.at(-1)).truth,2);
 await f.render({sourceContext:{...f.props.sourceContext,strand:'-'}});assert.equal(f.changes.length,1);assert.ok(f.changes[0].includes('"unknown":900719925474099312345'));
}));
test('actual nanopore reviewed delete/add callbacks cannot revive after cancel/reopen or draft replacement',()=>fixture(async f=>{
 await act(async()=>f.action('delete:0').props.onClick());const oldConfirm=f.action('confirm-delete').props.onClick;await act(async()=>f.action('cancel-delete').props.onClick());await act(async()=>f.action('delete:1').props.onClick());await act(async()=>oldConfirm());assert.deepEqual(f.changes,[]);await act(async()=>f.action('cancel-delete').props.onClick());
 await act(async()=>f.action('add').props.onClick());const oldAdd=f.action('confirm-add').props.onClick;await act(async()=>f.field('$new:kind').props.onChange({target:{value:'deletion'}}));await act(async()=>oldAdd());assert.deepEqual(f.changes,[]);
 await act(async()=>f.action('cancel-add').props.onClick());assert.equal(f.guard().status,'ready');
}));
test('actual nanopore1001row roster reaches original tail without whole-input rebuild or metadata fanout',()=>fixture(async f=>{
 const rows=()=>f.nodes().filter(n=>typeof n.props?.['data-nanopore-row']==='number');assert.equal(rows().length,50);assert.equal(f.builds,1);
 for(let i=0;i<20;i++)await act(async()=>f.action('next').props.onClick());assert.equal(rows().length,1);assert.equal(rows()[0].props['data-nanopore-row'],1000);assert.equal(f.builds,1);
 await f.render({onExport:value=>f.exports.push(value)});assert.equal(f.builds,1);await act(async()=>f.action('export').props.onClick());assert.deepEqual(f.exports,[f.original]);
},{input:JSON.stringify({config:{genome_size:2000},hypotheses:Array.from({length:1001},(_,i)=>({kind:'deletion',start:i,end:i+1,evidence_types:['custom metadata']})),truth:1000})}));
test('actual nanopore advanced coordinates stay untouched while supported weights remain editable and readonly-copyable',()=>fixture(async f=>{
 await act(async()=>f.action('edit:0').props.onClick());assert.equal(f.field('$target:0').props.readOnly,true);assert.equal(f.guard().status,'ready');
 await act(async()=>f.field('$hyp:0:prior').props.onChange({target:{value:'2'}}));await act(async()=>f.field('$hyp:0:prior').props.onKeyDown(f.key('Enter','$hyp:0:prior')));
 const value=JSON.parse(f.changes.at(-1));assert.equal(value.hypotheses[0].start,-0.5);assert.equal(value.hypotheses[0].end,30.5);assert.equal(value.hypotheses[0].prior,2);
 await f.render({readOnly:true});assert.equal(f.field('prefix').props.readOnly,true);const before=f.changes.length;await act(async()=>f.field('prefix').props.onChange({target:{value:'900'}}));assert.equal(f.changes.length,before);await act(async()=>f.action('export').props.onClick());assert.equal(f.exports.at(-1),f.props.input);
},{input:'{"config":{"genome_size":10,"prefix":0.5},"hypotheses":[{"kind":"deletion","start":-0.5,"end":30.5,"prior":1},{"kind":"reference","start":0,"end":0}],"truth":0}'}));
test('actual nanopore add waits for composition and deletion review cannot discard another raw field',()=>fixture(async f=>{
 await act(async()=>f.action('delete:0').props.onClick());await act(async()=>f.field('prefix').props.onChange({target:{value:'-'}}));await act(async()=>f.action('confirm-delete').props.onClick());assert.deepEqual(f.changes,[]);await act(async()=>f.action('cancel-delete').props.onClick());assert.equal(f.field('prefix').props.value,'-');assert.equal(f.guard().status,'blocked');await act(async()=>f.field('prefix').props.onKeyDown(f.key('Escape','prefix')));
 await act(async()=>f.action('add').props.onClick());await act(async()=>f.field('$new:kind').props.onChange({target:{value:'deletion'}}));await act(async()=>f.field('$new:target').props.onChange({target:{value:'boundary:5'}}));await act(async()=>f.field('$new:target').props.onCompositionStart());await act(async()=>f.action('confirm-add').props.onClick());assert.deepEqual(f.changes,[]);
 await act(async()=>f.field('$new:target').props.onCompositionEnd());await act(async()=>f.action('confirm-add').props.onClick());const value=JSON.parse(f.changes.at(-1));assert.equal(value.hypotheses.length,4);assert.deepEqual(value.hypotheses[3],{kind:'deletion',start:5,end:5});assert.equal(value.truth,2);
}));
test('actual evaluator truth cannot blur-commit during native composition',()=>fixture(async f=>{
 await act(async()=>f.field('$truth').props.onCompositionStart?.());
 await act(async()=>f.field('$truth').props.onChange({target:{value:'1'}}));
 await act(async()=>f.field('$truth').props.onBlur());assert.deepEqual(f.changes,[],'composition is not an explicit completed truth edit');
 await act(async()=>f.field('$truth').props.onCompositionEnd());
 await act(async()=>f.field('$truth').props.onBlur());assert.equal(JSON.parse(f.changes.at(-1)).truth,1);
}));
test('actual explicit new-set truth prevents Add confirmation until composition finishes',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());
 for(const [key,value] of [['kind','deletion'],['target','3-5']])await act(async()=>f.field('$new:'+key).props.onChange({target:{value}}));
 await act(async()=>f.field('$new:explicitTruth').props.onCompositionStart?.());
 await act(async()=>f.field('$new:explicitTruth').props.onChange({target:{value:'0'}}));
 await act(async()=>f.action('confirm-add').props.onClick());assert.deepEqual(f.changes,[],'truth composition must not finalize the row transaction');
 await act(async()=>f.field('$new:explicitTruth').props.onCompositionEnd());
 await act(async()=>f.action('confirm-add').props.onClick());assert.equal(JSON.parse(f.changes.at(-1)).truth,0);
},{input:'{"config":{"genome_size":100}}'}));
test('actual nanopore malformed declared values remain inspectable without object-to-string crashes',()=>fixture(async f=>{
 await act(async()=>f.action('edit:0').props.onClick());assert.equal(f.field('$hyp:0:kind').props.value,'__advanced_kind__');assert.equal(f.guard().status,'ready');assert.deepEqual(f.changes,[]);
},{input:'{"policy":{"toString":0},"hypotheses":[{"kind":{"toString":0},"start":0,"end":0}],"truth":0}'}));
test('actual nanopore deletion requires explicit review and preserves chosen original truth occurrence',()=>fixture(async f=>{
 await act(async()=>f.action('delete:0').props.onClick());assert.deepEqual(f.changes,[]);assert.equal(f.guard().status,'blocked');assert.ok(f.action('confirm-delete'));
 await act(async()=>f.action('confirm-delete').props.onClick());assert.equal(f.changes.length,1);const next=JSON.parse(f.changes[0]);assert.equal(next.truth,1);assert.equal(next.hypotheses[1].kind,'inversion');assert.ok(f.changes[0].includes('"unknown":900719925474099312345'));assert.ok(f.changes[0].includes('"vendor":{"x":1,"x":2}'));
 await act(async()=>f.action('delete:1').props.onClick());assert.equal(f.changes.length,1);assert.equal(f.action('confirm-delete'),undefined);assert.ok(f.nodes().some(n=>n.props?.role==='status'&&String(n.props.children).includes('Choose another evaluator truth')));
}));
test('actual nanopore add is explicit kind/target/truth with omitted optional fields retained',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());assert.deepEqual(f.changes,[]);assert.equal(f.guard().status,'blocked');
 const set=async(key,value)=>act(async()=>f.field(key).props.onChange({target:{value}}));
 await set('$new:kind','deletion');await set('$new:target','3-5');await act(async()=>f.action('confirm-add').props.onClick());assert.deepEqual(f.changes,[]);
 await set('$new:explicitTruth','0');await act(async()=>f.action('confirm-add').props.onClick());const value=JSON.parse(f.changes.at(-1));assert.deepEqual(value.hypotheses,[{kind:'deletion',start:2,end:5}]);assert.equal(value.truth,0);assert.deepEqual(value.config,{genome_size:100});
},{input:'{"config":{"genome_size":100},"vendor":1}'}));
test('actual nanopore row/deletion/export callbacks retire across raw source and actor ABA',()=>fixture(async f=>{
 await act(async()=>f.action('delete:0').props.onClick());const oldConfirm=f.action('confirm-delete').props.onClick,oldExport=f.action('export').props.onClick;
 await f.render({owner:{},input:f.original.replace('"truth":2','"truth":1')});await act(async()=>{oldConfirm();oldExport();});assert.deepEqual(f.changes,[]);assert.deepEqual(f.exports,[]);
 const oldField=f.field('prefix').props.onChange;await act(async()=>{f.revoke();oldField({target:{value:'999'}});});f.activate('other');assert.equal(f.nodes().some(n=>n.props?.['data-nanopore-row']),false);f.activate('nano-user');await act(async()=>oldField({target:{value:'999'}}));assert.deepEqual(f.changes,[]);
}));

async function newTruthKey(f,key,extra={}){const node=f.field('$new:explicitTruth'),event={...f.key(key,'$new:explicitTruth'),prevented:false,preventDefault(){this.prevented=true;},...extra};assert.equal(typeof node?.props.onKeyDown,'function');await act(async()=>node.props.onKeyDown(event));return event;}
const setNew=async(f,key,value)=>act(async()=>f.field('$new:'+key).props.onChange({target:{value}}));
test('new-set truth numeric Escape restores only its local baseline and Enter never adds a hypothesis',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());await setNew(f,'kind','deletion');await setNew(f,'target','3-5');await setNew(f,'prior','1e-');await setNew(f,'explicitTruth','-');await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'');assert.equal(f.field('$new:prior').props.value,'1e-');assert.ok(f.action('confirm-add'));
 await setNew(f,'explicitTruth','0');await newTruthKey(f,'Enter');assert.deepEqual(f.changes,[]);assert.equal(f.guard().status,'blocked','local truth preparation is not reviewed hypothesis confirmation');assert.ok(f.nodes().some(node=>node.props?.role==='status'&&String(node.props.children).includes('prepared locally')));
 await setNew(f,'explicitTruth','-');await newTruthKey(f,'Enter');assert.equal(f.field('$new:explicitTruth').props.value,'-');await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'0');assert.equal(f.field('$new:prior').props.value,'1e-');assert.equal(f.field('$new:kind').props.value,'deletion');assert.equal(f.field('$new:target').props.value,'3-5');assert.deepEqual(f.changes,[]);await act(async()=>f.action('cancel-add').props.onClick());assert.equal(f.field('$new:explicitTruth'),undefined);assert.equal(f.guard().status,'ready');
},{input:'{ "config":{"genome_size":100},"hypotheses":[],"unknown":900719925474099312345,"vendor":{"x":1,"x":2} }'}));
test('new-set truth local numeric zero is explicit and never replaced by the producer default index one',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());await setNew(f,'kind','deletion');await setNew(f,'target','3-5');await setNew(f,'explicitTruth','0e0');await newTruthKey(f,'Enter');assert.deepEqual(f.changes,[]);await setNew(f,'explicitTruth','');await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'0e0');await act(async()=>f.action('confirm-add').props.onClick());assert.equal(f.changes.length,1);assert.equal(JSON.parse(f.changes[0]).truth,0);assert.deepEqual(JSON.parse(f.changes[0]).hypotheses,[{kind:'deletion',start:2,end:5}]);assert.ok(f.changes[0].includes('"unknown":900719925474099312345'));
},{input:'{"config":{"genome_size":100},"unknown":900719925474099312345}'}));
test('new-set truth never initializes from an unbound supplied zero or numeric default',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());assert.equal(f.field('$new:explicitTruth').props.value,'');await setNew(f,'explicitTruth','-');await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'');assert.deepEqual(f.changes,[]);assert.equal(JSON.parse(f.props.input).truth,0);
},{input:'{"config":{"genome_size":100},"hypotheses":[],"truth":0}'}));
for(const truth of ['',',"truth":0'])test('already-bound original truth keeps explicit Add unchanged without new truth entry '+truth,()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());assert.equal(f.field('$new:explicitTruth'),undefined);await setNew(f,'kind','deletion');await setNew(f,'target','3-5');await act(async()=>f.action('confirm-add').props.onClick());assert.equal(f.changes.length,1);const result=JSON.parse(f.changes[0]);assert.equal(result.hypotheses.length,3);if(truth)assert.equal(result.truth,0);else assert.equal(Object.hasOwn(result,'truth'),false);
},{input:'{"config":{"genome_size":100},"hypotheses":[{"kind":"reference","start":0,"end":0},{"kind":"deletion","start":10,"end":20}]'+truth+'}'}));

const unboundTruth='{ "config":{"genome_size":100},"hypotheses":[{"kind":"reference","start":0,"end":0}],"unknown":900719925474099312345,"vendor":{"x":1,"x":2} }';
test('new-set truth local bounds, modifiers and bubbled keys never review the whole addition',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());await setNew(f,'kind','deletion');await setNew(f,'target','3-5');await setNew(f,'prior','3e-1');await setNew(f,'explicitTruth','1');await newTruthKey(f,'Enter');
 for(const raw of ['','-','1.5','2','-1','1e309','9007199254740993']){await setNew(f,'explicitTruth',raw);await newTruthKey(f,'Enter');assert.equal(f.field('$new:explicitTruth').props.value,raw);assert.deepEqual(f.changes,[]);assert.ok(f.nodes().some(node=>node.props?.role==='alert'&&String(node.props.children).includes('0 to 1')));}
 await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'1');await setNew(f,'explicitTruth','-');for(const extra of [{ctrlKey:true},{altKey:true},{metaKey:true},{shiftKey:true},{isComposing:true},{nativeEvent:{isComposing:true}},{keyCode:229},{nativeEvent:{keyCode:229}},{defaultPrevented:true},{target:{}}]){assert.equal((await newTruthKey(f,'Escape',extra)).prevented,false);assert.equal(f.field('$new:explicitTruth').props.value,'-');}
 await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'1');assert.equal(f.field('$new:prior').props.value,'3e-1');assert.equal(f.guard().status,'blocked');assert.deepEqual(f.changes,[]);
},{input:unboundTruth}));
for(const key of ['Enter','Escape'])test('held new-set truth '+key+' cannot overwrite a same-event metadata sibling',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());await setNew(f,'kind','deletion');await setNew(f,'target','3-5');await setNew(f,'explicitTruth','0');await newTruthKey(f,'Enter');await setNew(f,'explicitTruth','1');const old=f.field('$new:explicitTruth'),metadata=f.field('$new:target');await act(async()=>{metadata.props.onChange({target:{value:'6-8'}});old.props.onKeyDown({...f.key(key,'$new:explicitTruth'),target:old,currentTarget:old});});assert.equal(f.field('$new:target').props.value,'6-8');assert.equal(f.field('$new:explicitTruth').props.value,'1');await setNew(f,'explicitTruth','-');await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'0');assert.equal(f.field('$new:target').props.value,'6-8');assert.deepEqual(f.changes,[]);
},{input:unboundTruth}));
test('local truth preparation and same-event raw changes retire held Add, Cancel and numeric callbacks',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());await setNew(f,'kind','deletion');await setNew(f,'target','3-5');await setNew(f,'explicitTruth','0');await newTruthKey(f,'Enter');await setNew(f,'explicitTruth','1');let node=f.field('$new:explicitTruth'),oldAdd=f.action('confirm-add').props.onClick,oldCancel=f.action('cancel-add').props.onClick;await act(async()=>{node.props.onKeyDown(f.key('Enter','$new:explicitTruth'));oldAdd();oldCancel();});assert.ok(f.field('$new:explicitTruth'));assert.deepEqual(f.changes,[]);
 node=f.field('$new:explicitTruth');await act(async()=>{node.props.onChange({target:{value:'0e0'}});node.props.onChange({target:{value:'99'}});node.props.onKeyDown({...f.key('Enter','$new:explicitTruth'),target:node,currentTarget:node});});assert.equal(f.field('$new:explicitTruth').props.value,'0e0');await setNew(f,'explicitTruth','-');await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'1');assert.deepEqual(f.changes,[]);
},{input:unboundTruth}));
test('new-set truth admitted composition keeps local Enter, Escape and review blocked while stale completion cannot end its successor',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());await setNew(f,'kind','deletion');await setNew(f,'target','3-5');await setNew(f,'explicitTruth','0');await newTruthKey(f,'Enter');const start=f.field('$new:explicitTruth'),oldAdd=f.action('confirm-add').props.onClick;
 await act(async()=>start.props.onChange({target:{value:'1'},nativeEvent:{isComposing:true}}));assert.equal(f.field('$new:explicitTruth').props.value,'0','unadmitted marked continuation cannot adopt the current addition');
 await act(async()=>{start.props.onCompositionStart();start.props.onChange({target:{value:'1'},isComposing:true,nativeEvent:{isComposing:true}});start.props.onKeyDown({...f.key('Enter','$new:explicitTruth'),target:start,currentTarget:start});oldAdd();});assert.equal(f.field('$new:explicitTruth').props.value,'1');await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'1');assert.deepEqual(f.changes,[]);
 const oldEnd=f.field('$new:explicitTruth').props.onCompositionEnd;await act(async()=>oldEnd());await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'0');await act(async()=>f.field('$new:explicitTruth').props.onCompositionStart());await setNew(f,'explicitTruth','1');await act(async()=>oldEnd());await newTruthKey(f,'Escape');await act(async()=>f.action('confirm-add').props.onClick());assert.equal(f.field('$new:explicitTruth').props.value,'1');assert.deepEqual(f.changes,[]);await act(async()=>f.field('$new:explicitTruth').props.onCompositionEnd());await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'0');
},{input:unboundTruth}));
test('new-set truth own Escape preserves the addition while metadata Escape retains its original whole-add cancel',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());await setNew(f,'target','3-5');await setNew(f,'explicitTruth','-');await newTruthKey(f,'Escape');assert.ok(f.action('confirm-add'));assert.equal(f.field('$new:target').props.value,'3-5');const metadata=f.field('$new:target');await act(async()=>metadata.props.onKeyDown(f.key('Escape','$new:target')));assert.equal(f.action('confirm-add'),undefined);assert.equal(f.guard().status,'ready');assert.deepEqual(f.changes,[]);
},{input:unboundTruth}));
test('new-set truth markers and preparation cannot revive after cancel/reopen, source ABA or actor retirement',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());await setNew(f,'explicitTruth','1');await newTruthKey(f,'Enter');const old=f.field('$new:explicitTruth'),oldKey=old.props.onKeyDown,oldEnd=old.props.onCompositionEnd;await act(async()=>f.action('cancel-add').props.onClick());await act(async()=>f.action('add').props.onClick());await setNew(f,'explicitTruth','0');await act(async()=>f.field('$new:explicitTruth').props.onCompositionStart());await act(async()=>{oldEnd();oldKey({...f.key('Escape','$new:explicitTruth'),target:old,currentTarget:old});});await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'0');await act(async()=>f.field('$new:explicitTruth').props.onCompositionEnd());await newTruthKey(f,'Escape');assert.equal(f.field('$new:explicitTruth').props.value,'');
 const context=f.props.sourceContext;await f.render({sourceContext:{...context,strand:'-'}});await f.render({sourceContext:context});await act(async()=>f.action('add').props.onClick());await setNew(f,'explicitTruth','0');await act(async()=>oldKey({...f.key('Escape','$new:explicitTruth'),target:old,currentTarget:old}));assert.equal(f.field('$new:explicitTruth').props.value,'0');const actorNode=f.field('$new:explicitTruth');await act(async()=>{f.revoke();actorNode.props.onKeyDown({...f.key('Enter','$new:explicitTruth'),target:actorNode,currentTarget:actorNode});});await act(async()=>f.activate('other'));await act(async()=>f.activate('nano-user'));await act(async()=>oldKey({key:'Enter',target:old,currentTarget:old,preventDefault(){},stopPropagation(){}}));assert.deepEqual(f.changes,[]);
},{input:unboundTruth}));
test('new-set truth numeric callbacks remain retired through input, owner and readonly ABA',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());await setNew(f,'explicitTruth','1');await newTruthKey(f,'Enter');const old=f.field('$new:explicitTruth'),held=old.props.onKeyDown,initialOwner=f.props.owner;
 for(const [away,back] of [[{input:unboundTruth.replace('100','101')},{input:unboundTruth}],[{owner:{}},{owner:initialOwner}],[{readOnly:true},{readOnly:false}]]){await f.render(away);await f.render(back);await act(async()=>f.action('add').props.onClick());assert.equal(f.field('$new:explicitTruth').props.value,'');await setNew(f,'explicitTruth','0');await act(async()=>held({...f.key('Escape','$new:explicitTruth'),target:old,currentTarget:old}));assert.equal(f.field('$new:explicitTruth').props.value,'0');await act(async()=>f.action('cancel-add').props.onClick());assert.deepEqual(f.changes,[]);}
},{input:unboundTruth}));
