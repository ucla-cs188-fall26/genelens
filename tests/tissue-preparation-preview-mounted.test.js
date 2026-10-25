import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';
const require=createRequire(import.meta.url),file=new URL('../src/TissuePreparationPreview.jsx',import.meta.url);
let source=await readFile(file,'utf8');
source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
 const href=path.startsWith('.')?new URL(path,file).href:pathToFileURL(require.resolve(path)).href;
 if(path.endsWith('/tissue-preparation-fields.js'))return `import {readTissuePreparationInputFields as originalRead,patchTissuePreparationField} from ${JSON.stringify(href)};const readTissuePreparationInputFields=(...args)=>{globalThis.__tissuePreviewProbe.builds++;return originalRead(...args);};`;
 return `import ${binding} from ${JSON.stringify(href)};`;
});
source=source.replace('return <section','capture(<section').replace(/<\/section>;\r?\n}/,'</section>);return null;\n}');
const {code}=await transform(`let capture;export function setup(fn){capture=fn;}\n${source}`,{loader:'jsx',format:'esm'}),module=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
let candidateSerial=0;
async function fixture(run,{editable=false,candidateProvider=false}={}){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT,oldProbe=globalThis.__tissuePreviewProbe;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.__tissuePreviewProbe={builds:0};
 const actor=createVerifiedToolActor('tissue-user'),exports=[],changes=[];let tree,guard;
 module.setup(t=>{tree=t;});
 const rows=Array.from({length:1001},(_,i)=>({gene:`G${i}`,tissue:'blood',median_TPM:i,source:'user label'}));
 const raw=JSON.stringify({patient:{candidate_genes:[{gene:'G0',prior:0.25}],budget:1500},config:{budget:2000.5},expression:rows});
 const workspaceId=candidateProvider?'candidate-fixture-'+(++candidateSerial):'w';
 let props={input:raw,owner:{},sourceContext:{actorId:'tissue-user',workspaceId,kind:'tissue',source:'supplied-scenario'},readOnly:!editable,onExport:value=>exports.push(value),registerPreparationGuard:read=>{guard=read;return()=>{if(guard===read)guard=null;};}};
 const entry=candidateProvider?workspaceFieldStore.acquire(workspaceId,'research:tool:tissue','input',raw):null;
 const canvas={width:20,height:20},root=createRoot(canvas);
 const nodes=()=>{const out=[];function visit(n){if(!n||typeof n!=='object')return;out.push(n);for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(tree);return out;};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(module.default,props)));};
 if(editable)props.onChange=text=>{if(entry)workspaceFieldStore.set(entry,text);changes.push(text);props={...props,input:text};root.render(React.createElement(module.default,props));return true;};
 if(entry){props.readInputReceipt=expected=>workspaceFieldStore.value(entry)===expected?workspaceFieldStore.receipt(entry):null;props.isInputReceiptCurrent=receipt=>workspaceFieldStore.receiptCurrent(receipt);props.writeCandidateInput=(text,receipt)=>{if(props.readOnly||!workspaceFieldStore.receiptCurrent(receipt))return {accepted:false};const own=workspaceFieldStore.setWithReceipt(entry,text);changes.push(text);props={...props,input:workspaceFieldStore.value(entry)};root.render(React.createElement(module.default,props));return {accepted:true,receipt:own};};}
 const button=label=>nodes().find(n=>n.type==='button'&&(n.props?.['aria-label']===label||n.props?.children===label));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({raw,rows,exports,changes,nodes,render,button,activate:actor.activate,revoke:()=>activateWorkspaceFieldActor(null),externalWrite:value=>workspaceFieldStore.set(entry,value),onWrite:listener=>workspaceFieldStore.subscribe(entry,listener),currentRaw:()=>workspaceFieldStore.value(entry),get guard(){return guard;},get props(){return props;},get builds(){return globalThis.__tissuePreviewProbe.builds;}});}
 finally{await act(async()=>root.unmount());actor.retire();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;if(oldProbe===undefined)delete globalThis.__tissuePreviewProbe;else globalThis.__tissuePreviewProbe=oldProbe;}
}
test('actual candidate fields retain raw drafts across own writes and refuse store ABA',()=>fixture(async f=>{
 const inspect=f.button('Inspect candidate row 1');assert.ok(inspect,'actual candidate inspection required');
 await act(async()=>inspect.props.onClick());
 const field=name=>f.nodes().find(node=>node.props?.['data-tissue-candidate-field']===name);
 await act(async()=>field('min_reads').props.onChange({target:{value:'-'}}));assert.equal(f.guard().status,'blocked');
 await act(async()=>field('clinical_weight').props.onChange({target:{value:'2.5'}}));await act(async()=>field('clinical_weight').props.onBlur());assert.equal(f.changes.length,1);assert.equal(field('min_reads').props.value,'-');
 const node=field('min_reads');await act(async()=>node.props.onKeyDown({key:'Escape',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}}));assert.equal(f.guard().status,'ready');
 const old=field('prior').props.onChange,raw=f.changes.at(-1);await act(async()=>{f.externalWrite('{"external":true}');f.externalWrite(raw);old({target:{value:'0.7'}});});assert.equal(f.changes.length,1);
},{editable:true,candidateProvider:true}));
test('actual candidate rename reviews supplied expression dependency without rewriting observations',()=>fixture(async f=>{
 await act(async()=>f.button('Inspect candidate row 1').props.onClick());const field=()=>f.nodes().find(node=>node.props?.['data-tissue-candidate-field']==='gene');
 await act(async()=>field().props.onChange({target:{value:'RENAMED'}}));await act(async()=>field().props.onBlur());assert.equal(f.changes.length,0);assert.equal(f.guard().status,'blocked');
 assert.ok(f.nodes().some(node=>node.type==='p'&&String(node.props.children).includes('Supplied expression records remain unchanged')));
 await act(async()=>f.button('Confirm candidate change').props.onClick());assert.equal(f.changes.length,1);const value=JSON.parse(f.changes[0]);assert.equal(value.patient.candidate_genes[0].gene,'RENAMED');assert.deepEqual(value.expression,f.rows);assert.equal(f.guard().status,'ready');
},{editable:true,candidateProvider:true}));
test('actual candidate deletion is deliberate last-row safe and old review cannot borrow reopened authority',()=>fixture(async f=>{
 const raw='{"patient":{"candidate_genes":[{"gene":"A","prior":0.2,"unknown":900719925474099312345},{"gene":"B","prior":0.3}]},"expression":[]}';f.externalWrite(raw);await f.render({input:raw});
 await act(async()=>f.button('Inspect candidate row 2').props.onClick());await act(async()=>f.button('Review candidate deletion').props.onClick());const old=f.button('Confirm candidate change').props.onClick;
 await act(async()=>f.button('Cancel change and revert candidate draft').props.onClick());assert.equal(f.guard().status,'ready');
 await act(async()=>f.button('Review candidate deletion').props.onClick());await act(async()=>old());assert.equal(f.changes.length,0);
 await act(async()=>f.button('Confirm candidate change').props.onClick());assert.equal(f.changes.length,1);assert.ok(f.changes[0].includes('"unknown":900719925474099312345'));assert.deepEqual(JSON.parse(f.changes[0]).patient.candidate_genes.map(row=>row.gene),['A']);
 await act(async()=>f.button('Inspect candidate row 1').props.onClick());await act(async()=>f.button('Review candidate deletion').props.onClick());assert.equal(f.button('Confirm candidate change'),undefined);assert.equal(f.changes.length,1);
},{editable:true,candidateProvider:true}));
test('actual explicit candidate Add leaves omitted defaults untouched and refuses composition confirmation',()=>fixture(async f=>{
 const raw='{"patient":{"budget":1},"expression":[],"unknown":900719925474099312345}';f.externalWrite(raw);await f.render({input:raw});
 await act(async()=>f.button('Add supplied candidate').props.onClick());assert.equal(f.guard().status,'blocked');
 const field=key=>f.nodes().find(node=>node.props?.['data-tissue-new-field']===key);
 await act(async()=>field('gene').props.onChange({target:{value:'SUPPLIED'}}));await act(async()=>field('min_reads').props.onChange({target:{value:'1.5'}}));
 await act(async()=>field('prior').props.onCompositionStart());await act(async()=>field('prior').props.onChange({target:{value:'0.2'}}));await act(async()=>f.button('Review supplied candidate').props.onClick());assert.equal(f.button('Confirm candidate change'),undefined);assert.equal(f.changes.length,0);
 await act(async()=>field('prior').props.onCompositionEnd());await act(async()=>f.button('Review supplied candidate').props.onClick());await act(async()=>f.button('Confirm candidate change').props.onClick());assert.equal(f.changes.length,1);assert.deepEqual(JSON.parse(f.changes[0]).patient.candidate_genes,[{gene:'SUPPLIED',prior:0.2,min_reads:1.5}]);assert.deepEqual(JSON.parse(f.changes[0]).expression,[]);assert.ok(f.changes[0].includes('"unknown":900719925474099312345'));
},{editable:true,candidateProvider:true}));
test('actual missing candidate provider leaves old clean Run guard ready and new fields readonly copyable',()=>fixture(async f=>{
 await act(async()=>f.button('Inspect candidate row 1').props.onClick());const field=f.nodes().find(node=>node.props?.['data-tissue-candidate-field']==='gene');assert.equal(field.props.readOnly,true);assert.equal(field.props.disabled,undefined);assert.equal(field.props.value,'G0');
 await act(async()=>field.props.onChange({target:{value:'forbidden'}}));assert.equal(f.changes.length,0);assert.equal(f.guard().status,'ready');
},{editable:true}));
test('actual candidate paging and close preserve unfinished original row and retire prior row callbacks',()=>fixture(async f=>{
 const rows=Array.from({length:1001},(_,index)=>({gene:'C'+index,prior:0.0001})),raw=JSON.stringify({candidate_genes:rows});f.externalWrite(raw);await f.render({input:raw});
 for(let page=0;page<20;page++)await act(async()=>f.button('Next candidateGenes page').props.onClick());
 await act(async()=>f.button('Inspect candidate row 1001').props.onClick());const field=()=>f.nodes().find(node=>node.props?.['data-tissue-candidate-field']==='min_reads'),old=field().props.onChange;
 await act(async()=>field().props.onChange({target:{value:'-'}}));await act(async()=>f.button('Previous candidateGenes page').props.onClick());await act(async()=>f.button('Inspect candidate row 951').props.onClick());await act(async()=>f.button('Close candidate').props.onClick());assert.equal(field().props.value,'-');assert.equal(f.guard().status,'blocked');
 const node=field();await act(async()=>node.props.onKeyDown({key:'Escape',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}}));await act(async()=>f.button('Inspect candidate row 951').props.onClick());await act(async()=>old({target:{value:'999'}}));assert.equal(field().props.value,'');assert.equal(f.changes.length,0);
},{editable:true,candidateProvider:true}));
test('actual candidate notification preserves newer field intent and original draft on failure',()=>fixture(async f=>{
 let release,pending;await f.render({onCandidateInputIntent:()=>new Promise(resolve=>{release=resolve;})});await act(async()=>f.button('Inspect candidate row 1').props.onClick());
 const field=()=>f.nodes().find(node=>node.props?.['data-tissue-candidate-field']==='min_reads');
 await act(async()=>field().props.onChange({target:{value:'2.5'}}));await act(async()=>{pending=field().props.onBlur();});assert.equal(f.changes.length,0);assert.equal(f.guard().status,'blocked');
 await act(async()=>field().props.onChange({target:{value:'3.5'}}));await act(async()=>{release();await pending;});assert.equal(f.changes.length,0);assert.equal(field().props.value,'3.5');
 await f.render({onCandidateInputIntent:()=>Promise.reject(Error('private notification failure'))});await act(async()=>field().props.onBlur());assert.equal(f.changes.length,0);assert.equal(field().props.value,'3.5');
 await f.render({onCandidateInputIntent:()=>{}});await act(async()=>field().props.onBlur());assert.equal(f.changes.length,1);assert.equal(JSON.parse(f.changes[0]).patient.candidate_genes[0].min_reads,3.5);
},{editable:true,candidateProvider:true}));
test('old held review cannot consume a new same-input review after explicit cancellation',()=>fixture(async f=>{
 const raw='{"candidate_genes":[{"gene":"A","prior":0.2},{"gene":"B","prior":0.3}]}';f.externalWrite(raw);await f.render({input:raw});let release,pending;
 await f.render({onCandidateInputIntent:()=>new Promise(resolve=>{release=resolve;})});await act(async()=>f.button('Inspect candidate row 2').props.onClick());await act(async()=>f.button('Review candidate deletion').props.onClick());await act(async()=>{pending=f.button('Confirm candidate change').props.onClick();});
 await act(async()=>f.button('Cancel change and revert candidate draft').props.onClick());await act(async()=>f.button('Inspect candidate row 1').props.onClick());await act(async()=>f.button('Review candidate deletion').props.onClick());
 await act(async()=>{release();await pending;});assert.equal(f.changes.length,0);assert.ok(f.button('Confirm candidate change'));
 await f.render({onCandidateInputIntent:()=>{}});await act(async()=>f.button('Confirm candidate change').props.onClick());assert.equal(f.changes.length,1);assert.deepEqual(JSON.parse(f.changes[0]).candidate_genes.map(row=>row.gene),['B']);
},{editable:true,candidateProvider:true}));
test('candidate own-write receipt cannot be replaced by a reentrant newer write receipt',()=>fixture(async f=>{
 await act(async()=>f.button('Inspect candidate row 1').props.onClick());const field=()=>f.nodes().find(node=>node.props?.['data-tissue-candidate-field']==='clinical_weight');
 let once=false;const off=f.onWrite(()=>{if(once)return;once=true;const original=f.currentRaw();f.externalWrite('{"other":true}');f.externalWrite(original);});
 try{await act(async()=>field().props.onChange({target:{value:'2.5'}}));await act(async()=>field().props.onBlur());assert.equal(f.changes.length,1);assert.ok(f.nodes().some(node=>node.props?.role==='status'&&String(node.props.children).includes('input changed again')));assert.equal(field(),undefined,'obsolete editor is not rebound to a fresh foreign receipt');}
 finally{off();}
},{editable:true,candidateProvider:true}));
test('candidate actor revocation and readonly literal callbacks cannot edit or lose current copy access',()=>fixture(async f=>{
 await act(async()=>f.button('Inspect candidate row 1').props.onClick());const field=()=>f.nodes().find(node=>node.props?.['data-tissue-candidate-field']==='prior'),old=field().props.onChange;
 await act(async()=>{f.revoke();old({target:{value:'0.8'}});});assert.equal(f.changes.length,0);
 f.activate('other');f.activate('tissue-user');await f.render({owner:{}});await act(async()=>old({target:{value:'0.9'}}));assert.equal(f.changes.length,0);
 await f.render({readOnly:true});await act(async()=>f.button('Inspect candidate row 1').props.onClick());assert.equal(field().props.readOnly,true);assert.equal(field().props.disabled,undefined);assert.equal(field().props.value,'0.25');await act(async()=>field().props.onChange({target:{value:'1'}}));assert.equal(f.changes.length,0);
},{editable:true,candidateProvider:true}));
test('new candidate cancellation ends its own composition without enabling old Add callbacks',()=>fixture(async f=>{
 await act(async()=>f.button('Add supplied candidate').props.onClick());const field=()=>f.nodes().find(node=>node.props?.['data-tissue-new-field']==='gene');const old=field().props.onChange;
 await act(async()=>field().props.onCompositionStart());await act(async()=>field().props.onChange({target:{value:'unapplied'}}));await act(async()=>f.button('Cancel new candidate and revert draft').props.onClick());assert.equal(f.guard().status,'ready');
 await act(async()=>f.button('Add supplied candidate').props.onClick());await act(async()=>old({target:{value:'retired'}}));assert.equal(field().props.value,'');
 await act(async()=>f.button('Use empty supplied identifier').props.onClick());await act(async()=>f.button('Review supplied candidate').props.onClick());await act(async()=>f.button('Confirm candidate change').props.onClick());assert.equal(f.changes.length,1);assert.equal(JSON.parse(f.changes[0]).patient.candidate_genes.at(-1).gene,'');
},{editable:true,candidateProvider:true}));
test('candidate write exception retains raw draft without automatic retry',()=>fixture(async f=>{
 await f.render({writeCandidateInput:()=>{throw Error('private callback failure');}});await act(async()=>f.button('Inspect candidate row 1').props.onClick());const field=()=>f.nodes().find(node=>node.props?.['data-tissue-candidate-field']==='min_reads');
 await act(async()=>field().props.onChange({target:{value:'2.5'}}));await act(async()=>field().props.onBlur());assert.equal(f.changes.length,0);assert.equal(field().props.value,'2.5');assert.equal(f.guard().status,'blocked');assert.ok(f.nodes().some(node=>node.props?.role==='status'&&String(node.props.children).includes('could not be confirmed')));
},{editable:true,candidateProvider:true}));
for(const method of ['blur','Enter'])test('active retired candidate authority also refuses common numeric '+method,()=>fixture(async f=>{
 await act(async()=>f.button('Inspect candidate row 1').props.onClick());const candidate=()=>f.nodes().find(node=>node.props?.['data-tissue-candidate-field']==='min_reads'),budget=()=>f.nodes().find(node=>node.props?.['data-tissue-field']==='budget');
 await act(async()=>candidate().props.onChange({target:{value:'-'}}));await act(async()=>budget().props.onChange({target:{value:'2100'}}));
 await act(async()=>{f.externalWrite('{"external":true}');f.externalWrite(f.raw);if(method==='blur')budget().props.onBlur();else {const node=budget();node.props.onKeyDown({key:'Enter',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}});}});
 assert.equal(f.changes.length,0,'common fallback must not bypass active candidate receipt');assert.equal(candidate().props.value,'-');assert.equal(budget().props.value,'2100');assert.equal(f.guard().status,'blocked');
 await act(async()=>f.button('Revert unapplied candidate drafts').props.onClick());assert.equal(budget().props.value,'2100','explicit candidate revert retains independent common draft');await act(async()=>budget().props.onBlur());assert.equal(f.changes.length,1,'original common writer works only after candidate transaction is explicitly retired');
},{editable:true,candidateProvider:true}));
for(const outcome of ['false','throw'])test('current candidate review explicitly retries retained proposal after notification '+outcome,()=>fixture(async f=>{
 let notifications=0;await f.render({onCandidateInputIntent:()=>{notifications++;if(notifications===1){if(outcome==='throw')throw Error('private notification');return false;}}});
 await act(async()=>f.button('Inspect candidate row 1').props.onClick());const field=()=>f.nodes().find(node=>node.props?.['data-tissue-candidate-field']==='gene');await act(async()=>field().props.onChange({target:{value:'RETAINED'}}));await act(async()=>field().props.onBlur());const old=f.button('Confirm candidate change').props.onClick;
 await act(async()=>old());assert.equal(f.changes.length,0);assert.equal(field().props.value,'RETAINED');assert.equal(f.button('Confirm candidate change').props.disabled,false,'current unissued review is retryable after failure');
 await act(async()=>old());assert.equal(notifications,1,'old attempt cannot borrow the retained current retry');await act(async()=>f.button('Confirm candidate change').props.onClick());assert.equal(f.changes.length,1);assert.equal(JSON.parse(f.changes[0]).patient.candidate_genes[0].gene,'RETAINED');
},{editable:true,candidateProvider:true}));
test('invalid original review receipt is not rebranded and current review remains copyable and cancellable',()=>fixture(async f=>{
 await f.render({onCandidateInputIntent:()=>{f.externalWrite('{"external":true}');f.externalWrite(f.raw);}});await act(async()=>f.button('Inspect candidate row 1').props.onClick());const field=()=>f.nodes().find(node=>node.props?.['data-tissue-candidate-field']==='gene');await act(async()=>field().props.onChange({target:{value:'RETAINED'}}));await act(async()=>field().props.onBlur());const old=f.button('Confirm candidate change').props.onClick;
 await act(async()=>old());assert.equal(f.changes.length,0);assert.equal(field().props.value,'RETAINED');assert.equal(f.button('Confirm candidate change').props.disabled,true,'retired receipt never becomes confirmation authority');assert.equal(f.nodes().find(node=>node.props?.['aria-label']==='Candidate change review').props['aria-busy'],false,'retired authority is not misreported as an in-flight confirmation');assert.ok(f.button('Cancel change and revert candidate draft'));
 await act(async()=>f.button('Cancel change and revert candidate draft').props.onClick());assert.equal(f.guard().status,'ready');await f.render({onCandidateInputIntent:()=>{}});await act(async()=>f.button('Inspect candidate row 1').props.onClick());assert.equal(field().props.value,'G0');await act(async()=>old());assert.equal(f.changes.length,0);
},{editable:true,candidateProvider:true}));
test('actual tissue preview pages all1001 original rows and never rebuilds whole input on page/neutral updates',()=>fixture(async f=>{
 const rows=()=>f.nodes().filter(n=>typeof n.props?.['data-tissue-row']==='string'&&n.props['data-tissue-row'].startsWith('expression:'));
 assert.equal(rows().length,50);assert.equal(rows()[0].props['data-tissue-row'],'expression:0');assert.equal(f.builds,1);
 for(let page=0;page<20;page++)await act(async()=>f.button('Next expression page').props.onClick());
 assert.equal(rows().length,1);assert.equal(rows()[0].props['data-tissue-row'],'expression:1000');assert.equal(f.builds,1);
 await f.render({onExport:value=>f.exports.push(value)});assert.equal(f.builds,1);
 await act(async()=>f.button('Export original tissue input').props.onClick());assert.deepEqual(f.exports,[f.raw]);
}));

test('actual tissue numeric field names active path, retains other raw drafts and commits no implicit defaults',()=>fixture(async f=>{
 const input=key=>f.nodes().find(n=>n.props?.['data-tissue-field']===key),key=(name,field)=>{const node=input(field);return {key:name,target:node,currentTarget:node,preventDefault(){},stopPropagation(){}};};
 assert.ok(input('budget'),'effective-path numeric control required');assert.equal(input('budget').props.value,'2000.5');assert.equal(input('budget').props['data-tissue-path'],'config.budget');assert.equal(f.guard().status,'ready');
 await act(async()=>{input('budget').props.onChange({target:{value:'-'}});assert.equal(f.guard().status,'blocked');});assert.deepEqual(f.changes,[]);
 await act(async()=>input('max_tissues').props.onChange({target:{value:'5'}}));await act(async()=>input('max_tissues').props.onKeyDown(key('Enter','max_tissues')));
 assert.equal(input('budget').props.value,'-');assert.equal(f.guard().status,'blocked');assert.equal(JSON.parse(f.changes[0]).patient.max_tissues,5);assert.equal(JSON.parse(f.changes[0]).config.max_tissues,undefined);
 await act(async()=>input('budget').props.onChange({target:{value:'2000.125'}}));await act(async()=>input('budget').props.onKeyDown(key('Enter','budget')));
 const value=JSON.parse(f.changes.at(-1));assert.equal(value.config.budget,2000.125);assert.equal(value.patient.budget,1500);assert.equal(value.patient.max_invasiveness,undefined);assert.equal(f.guard().status,'ready');
 assert.ok(f.nodes().some(n=>n.props?.['data-tissue-table-scroll']&&n.props.style.overflowX==='auto'&&n.props.style.maxWidth==='100%'));
 await f.render({readOnly:true});const count=f.changes.length;await act(async()=>input('budget').props.onChange({target:{value:'999'}}));assert.equal(f.changes.length,count);assert.equal(input('budget').props.readOnly,true);
},{editable:true}));
test('actual complete Tissue model controls preserve incomplete depth and numeric drafts without defaults or Run',()=>fixture(async f=>{
 const field=key=>f.nodes().find(node=>node.props?.['data-tissue-field']===key);
 for(const key of ['depth_options','cost_per_million','detection_model','dispersion','sigmoid_scale','splice_read_multiplier','ase_read_multiplier','usable_read_fraction','coverage_grid','cost_penalty','invasiveness_penalty','turnaround_penalty','risk_penalty','robustness_sigma','seed','time_limit','$method'])assert.ok(field(key),key+' actual control');
 assert.equal(field('dispersion').props.value,'');assert.deepEqual(f.changes,[]);
 await act(async()=>field('depth_options').props.onChange({target:{value:'[30,'}}));assert.equal(f.guard().status,'blocked');await act(async()=>field('dispersion').props.onChange({target:{value:'4.5'}}));await act(async()=>field('dispersion').props.onBlur());assert.equal(field('depth_options').props.value,'[30,');assert.equal(f.guard().status,'blocked');
 const node=field('depth_options');await act(async()=>node.props.onKeyDown({key:'Escape',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}}));assert.equal(f.guard().status,'ready');await act(async()=>field('$method').props.onChange({target:{value:'greedy'}}));assert.equal(JSON.parse(f.changes.at(-1)).method,'greedy');
},{editable:true}));
test('actual tissue preview readonly inspection exports current original but stale actor/source callbacks cannot',()=>fixture(async f=>{
 const oldExport=f.button('Export original tissue input').props.onClick,oldPage=f.button('Next expression page').props.onClick;
 await act(async()=>{f.revoke();oldExport();oldPage();});assert.deepEqual(f.exports,[]);
 f.activate('other');assert.equal(f.nodes().some(n=>n.props?.['data-tissue-row']),false);
 f.activate('tissue-user');await act(async()=>oldExport());assert.deepEqual(f.exports,[]);
 await f.render({owner:{},sourceContext:{actorId:'tissue-user',workspaceId:'w',kind:'tissue',source:'replacement'}});
 await act(async()=>oldExport());assert.deepEqual(f.exports,[]);
 await act(async()=>f.button('Export original tissue input').props.onClick());assert.deepEqual(f.exports,[f.raw]);
}));

test('actual complete Tissue controls retain IME drafts and deny literal enum callbacks after actor retirement',()=>fixture(async f=>{
 const field=key=>f.nodes().find(node=>node.props?.['data-tissue-field']===key);
 await act(async()=>{field('depth_options').props.onCompositionStart();field('depth_options').props.onChange({target:{value:'[30.25,50]'}});});
 await act(async()=>field('depth_options').props.onBlur());assert.deepEqual(f.changes,[]);assert.equal(f.guard().status,'blocked');
 await act(async()=>field('depth_options').props.onCompositionEnd());await act(async()=>field('depth_options').props.onBlur());assert.deepEqual(JSON.parse(f.changes.at(-1)).patient.depth_options,[30.25,50]);
 await act(async()=>field('detection_model').props.onChange({target:{value:'sigmoid'}}));assert.equal(JSON.parse(f.changes.at(-1)).patient.detection_model,'sigmoid');
 const stale=field('$method').props.onChange,count=f.changes.length;await act(async()=>{f.revoke();stale({target:{value:'milp'}});});assert.equal(f.changes.length,count);
 f.activate('other');f.activate('tissue-user');await act(async()=>stale({target:{value:'greedy'}}));assert.equal(f.changes.length,count);
},{editable:true}));

test('actual tissue row preparation preserves mixed raw drafts and refuses cross-dataset switch and private receipt ABA',()=>fixture(async f=>{
 const raw='{"patient":{"candidate_genes":[{"gene":"G0"}],"tissues":[{"name":"shadow"}]},"config":{"tissues":[{"name":"blood","clinical_risk":1,"vendor":900719925474099312345}]},"expression":[{"gene":"G0","tissue":"blood","median_TPM":2}]}';
 f.externalWrite(raw);await f.render({input:raw});const inspect=f.button('Inspect tissue row 1');assert.ok(inspect,'actual effective tissue row inspection');await act(async()=>inspect.props.onClick());
 const field=key=>f.nodes().find(node=>node.props?.['data-tissue-option-field']===key);
 assert.equal(field('name').props.value,'blood');await act(async()=>field('turnaround').props.onChange({target:{value:'1e-'}}));assert.equal(f.guard().status,'blocked');
 await act(async()=>f.button('Inspect candidate row 1').props.onClick());assert.equal(field('turnaround').props.value,'1e-','switch cannot discard pending row draft');
 await act(async()=>field('clinical_risk').props.onChange({target:{value:'0.125'}}));await act(async()=>field('clinical_risk').props.onBlur());assert.equal(field('turnaround').props.value,'1e-');assert.equal(JSON.parse(f.changes.at(-1)).config.tissues[0].clinical_risk,0.125);assert.ok(f.changes.at(-1).includes('"vendor":900719925474099312345'));assert.deepEqual(JSON.parse(f.changes.at(-1)).expression,JSON.parse(raw).expression);
 const old=field('clinical_risk').props.onChange,count=f.changes.length,current=f.currentRaw();await act(async()=>{f.externalWrite('{"external":true}');f.externalWrite(current);old({target:{value:'2'}});});assert.equal(f.changes.length,count);
},{editable:true,candidateProvider:true}));

test('actual tissue rename and singleton deletion are explicit reviews preserving observations and shadow rows',()=>fixture(async f=>{
 const raw='{"patient":{"tissues":[{"name":"shadow"}]},"config":{"tissues":[{"name":"blood"}]},"expression":[{"gene":"G","tissue":"blood","median_TPM":2}]}';f.externalWrite(raw);await f.render({input:raw});
 await act(async()=>f.button('Inspect tissue row 1').props.onClick());const field=key=>f.nodes().find(node=>node.props?.['data-tissue-option-field']===key);
 await act(async()=>field('name').props.onChange({target:{value:'skin'}}));await act(async()=>field('name').props.onBlur());assert.deepEqual(f.changes,[]);assert.equal(f.guard().status,'blocked');
 await act(async()=>f.button('Confirm tissue change').props.onClick());assert.equal(f.changes.length,1);assert.deepEqual(JSON.parse(f.changes[0]).patient.tissues,[{name:'shadow'}]);assert.deepEqual(JSON.parse(f.changes[0]).expression,JSON.parse(raw).expression);
 await act(async()=>f.button('Review tissue deletion').props.onClick());assert.equal(f.changes.length,1);await act(async()=>f.button('Confirm tissue change').props.onClick());assert.deepEqual(JSON.parse(f.changes[1]).config.tissues,[]);assert.deepEqual(JSON.parse(f.changes[1]).expression,JSON.parse(raw).expression);
},{editable:true,candidateProvider:true}));

test('actual tissue Add omits defaults and refuses native composition confirmation before explicit review',()=>fixture(async f=>{
 const raw='{"patient":{"tissues":[]},"expression":[],"unknown":900719925474099312345}';f.externalWrite(raw);await f.render({input:raw});
 await act(async()=>f.button('Add supplied tissue').props.onClick());const field=key=>f.nodes().find(node=>node.props?.['data-tissue-new-field']===key);
 await act(async()=>field('name').props.onChange({target:{value:'skin'}}));await act(async()=>field('feasible').props.onChange({target:{value:'false'}}));await act(async()=>field('collection_cost').props.onCompositionStart());await act(async()=>field('collection_cost').props.onChange({target:{value:'2.25'}}));
 await act(async()=>f.button('Review supplied tissue').props.onClick());assert.equal(f.button('Confirm tissue change'),undefined);assert.deepEqual(f.changes,[]);
 await act(async()=>field('collection_cost').props.onCompositionEnd());await act(async()=>f.button('Review supplied tissue').props.onClick());await act(async()=>f.button('Confirm tissue change').props.onClick());assert.deepEqual(JSON.parse(f.changes[0]).patient.tissues,[{name:'skin',feasible:false,collection_cost:2.25}]);assert.ok(f.changes[0].includes('"unknown":900719925474099312345'));assert.equal(f.guard().status,'ready');
},{editable:true,candidateProvider:true}));

test('actual new tissue feasibility refuses invalid strings and preserves explicit true false omission cycles',()=>fixture(async f=>{
 const raw='{"tissues":[]}';f.externalWrite(raw);await f.render({input:raw});await act(async()=>f.button('Add supplied tissue').props.onClick());const field=key=>f.nodes().find(node=>node.props?.['data-tissue-new-field']===key);await act(async()=>field('name').props.onChange({target:{value:'skin'}}));
 for(const value of ['__advanced__','invalid','TRUE','0']){await act(async()=>field('feasible').props.onChange({target:{value}}));assert.equal(field('feasible').props.value,'',value+' does not become a boolean draft');assert.deepEqual(f.changes,[]);}
 for(const value of ['true','false','']){await act(async()=>field('feasible').props.onChange({target:{value}}));assert.equal(field('feasible').props.value,value);}
 await act(async()=>f.button('Review supplied tissue').props.onClick());await act(async()=>f.button('Confirm tissue change').props.onClick());assert.deepEqual(JSON.parse(f.changes[0]).tissues,[{name:'skin'}],'explicit omission is not false');
 for(const [name,value]of [['blood','true'],['muscle','false']]){await act(async()=>f.button('Add supplied tissue').props.onClick());await act(async()=>field('name').props.onChange({target:{value:name}}));await act(async()=>field('feasible').props.onChange({target:{value}}));await act(async()=>f.button('Review supplied tissue').props.onClick());await act(async()=>f.button('Confirm tissue change').props.onClick());assert.equal(JSON.parse(f.changes.at(-1)).tissues.at(-1).feasible,value==='true');}
},{editable:true,candidateProvider:true}));

test('actual tissue feasibility current positive and readonly copy preserve literal actor/source retirement',()=>fixture(async f=>{
 const raw='{"tissues":[{"name":"blood","feasible":true}]}';f.externalWrite(raw);await f.render({input:raw});await act(async()=>f.button('Inspect tissue row 1').props.onClick());const field=key=>f.nodes().find(node=>node.props?.['data-tissue-option-field']===key);
 await act(async()=>field('feasible').props.onChange({target:{value:'false'}}));assert.equal(JSON.parse(f.changes[0]).tissues[0].feasible,false);const old=field('feasible').props.onChange,count=f.changes.length;
 await act(async()=>{f.revoke();old({target:{value:'true'}});});assert.equal(f.changes.length,count);f.activate('other');f.activate('tissue-user');await act(async()=>old({target:{value:'true'}}));assert.equal(f.changes.length,count);
 await f.render({owner:{},readOnly:true});await act(async()=>f.button('Inspect tissue row 1').props.onClick());assert.equal(field('name').props.readOnly,true);assert.equal(field('name').props.disabled,undefined);assert.equal(field('name').props.value,'blood');
},{editable:true,candidateProvider:true}));

test('actual tissue feasibility refuses omitted advanced and invalid select values before creating a draft or write',()=>fixture(async f=>{
 let notifications=0;await f.render({onCandidateInputIntent:()=>{notifications++;}});
 for(const feasible of [undefined,'advanced original']){
  const row={name:'blood',...(feasible===undefined?{}:{feasible})},raw=JSON.stringify({tissues:[row]});f.externalWrite(raw);await f.render({input:raw});await act(async()=>f.button('Inspect tissue row 1').props.onClick());const field=()=>f.nodes().find(node=>node.props?.['data-tissue-option-field']==='feasible'),handler=field().props.onChange,count=f.changes.length;
  for(const value of ['','__advanced__','invalid','TRUE']){await act(async()=>handler({target:{value}}));assert.equal(f.changes.length,count,value+' creates no write');assert.equal(notifications,0,value+' creates no input intent');assert.equal(f.guard().status,'ready',value+' creates no raw draft');assert.equal(f.currentRaw(),raw);}
  await act(async()=>field().props.onChange({target:{value:'true'}}));assert.equal(JSON.parse(f.changes.at(-1)).tissues[0].feasible,true);await act(async()=>field().props.onChange({target:{value:'false'}}));assert.equal(JSON.parse(f.changes.at(-1)).tissues[0].feasible,false);
  notifications=0;
 }
},{editable:true,candidateProvider:true}));

test('actual expression tail row editing preserves original index opaque source and mixed IME drafts',()=>fixture(async f=>{
 for(let page=0;page<20;page++)await act(async()=>f.button('Next expression page').props.onClick());const inspect=f.button('Inspect expression row 1001');assert.ok(inspect,'actual expression original ordinal inspection');await act(async()=>inspect.props.onClick());
 const field=key=>f.nodes().find(node=>node.props?.['data-tissue-expression-field']===key);assert.equal(field('gene').props.value,'G1000');assert.equal(field('median_TPM').props.value,'1000');assert.equal(field('expression_variability').props.value,'');
 await act(async()=>{field('median_TPM').props.onCompositionStart();field('median_TPM').props.onChange({target:{value:'0.125'}});});await act(async()=>field('median_TPM').props.onBlur());assert.deepEqual(f.changes,[]);assert.equal(f.guard().status,'blocked');
 await act(async()=>f.button('Inspect candidate row 1').props.onClick());assert.equal(field('median_TPM').props.value,'0.125');await act(async()=>field('median_TPM').props.onCompositionEnd());await act(async()=>field('median_TPM').props.onBlur());const saved=JSON.parse(f.changes[0]);assert.equal(saved.expression[1000].median_TPM,0.125);assert.equal(saved.expression[999].median_TPM,999);assert.equal(saved.expression[1000].source,'user label');assert.equal(Object.hasOwn(saved.expression[1000],'expression_variability'),false);
 const old=field('source').props.onChange,count=f.changes.length,current=f.currentRaw();await act(async()=>{f.externalWrite('{}');f.externalWrite(current);old({target:{value:'not adopted'}});});assert.equal(f.changes.length,count);
},{editable:true,candidateProvider:true}));

test('actual expression explicit Add keeps absent source and variability omitted and pair review does not invent coverage',()=>fixture(async f=>{
 const raw='{"patient":{"candidate_genes":[{"gene":"G"}],"tissues":[{"name":"blood"}]},"unknown":900719925474099312345}';f.externalWrite(raw);await f.render({input:raw});const add=f.button('Add supplied expression');assert.ok(add,'actual deliberate expression Add');await act(async()=>add.props.onClick());const field=key=>f.nodes().find(node=>node.props?.['data-tissue-new-field']===key);
 for(const [key,value] of [['gene','G'],['tissue','blood'],['median_TPM','0.25']])await act(async()=>field(key).props.onChange({target:{value}}));
 await act(async()=>f.button('Review supplied expression').props.onClick());assert.deepEqual(f.changes,[]);await act(async()=>f.button('Confirm expression change').props.onClick());assert.deepEqual(JSON.parse(f.changes[0]).expression,[{gene:'G',tissue:'blood',median_TPM:0.25}]);assert.ok(f.changes[0].includes('900719925474099312345'));
 await act(async()=>f.button('Inspect expression row 1').props.onClick());const selected=key=>f.nodes().find(node=>node.props?.['data-tissue-expression-field']===key);await act(async()=>selected('tissue').props.onChange({target:{value:'skin'}}));await act(async()=>selected('tissue').props.onBlur());assert.equal(f.changes.length,1);await act(async()=>f.button('Confirm expression change').props.onClick());assert.equal(JSON.parse(f.changes[1]).expression[0].tissue,'skin');assert.deepEqual(JSON.parse(f.changes[1]).patient.tissues,[{name:'blood'}]);
},{editable:true,candidateProvider:true}));

test('actual expression partial variability Add requires an explicit number and preserves no inferred provenance',()=>fixture(async f=>{
 const raw='{"expression":[{"gene":"G","tissue":"blood","median_TPM":2,"expression_variability":0.1}]}';f.externalWrite(raw);await f.render({input:raw});await act(async()=>f.button('Add supplied expression').props.onClick());const field=key=>f.nodes().find(node=>node.props?.['data-tissue-new-field']===key);
 for(const [key,value] of [['gene','H'],['tissue','blood'],['median_TPM','1.5']])await act(async()=>field(key).props.onChange({target:{value}}));await act(async()=>f.button('Review supplied expression').props.onClick());assert.equal(f.button('Confirm expression change'),undefined);assert.deepEqual(f.changes,[]);
 await act(async()=>field('expression_variability').props.onChange({target:{value:'0.2'}}));await act(async()=>f.button('Review supplied expression').props.onClick());await act(async()=>f.button('Confirm expression change').props.onClick());assert.deepEqual(JSON.parse(f.changes[0]).expression[1],{gene:'H',tissue:'blood',median_TPM:1.5,expression_variability:0.2});
},{editable:true,candidateProvider:true}));

test('actual supplied observation labels match captured required pair TPM and conditional variability',()=>fixture(async f=>{
 for(const withVariability of [false,true]){
  const raw=JSON.stringify({expression:[{gene:'G',tissue:'blood',median_TPM:2,...(withVariability?{expression_variability:0.1}:{})}]});f.externalWrite(raw);await f.render({input:raw});await act(async()=>f.button('Add supplied expression').props.onClick());
  const label=key=>{const node=f.nodes().find(node=>node.type==='label'&&[node.props.children].flat().some(child=>child?.props?.['data-tissue-new-field']===key));assert.ok(node);return [node.props.children].flat().filter(value=>typeof value==='string').join('');};
  for(const key of ['gene','tissue','median_TPM'])assert.match(label(key),/required/i,key);assert.match(label('expression_variability'),withVariability?/required/i:/optional/i);assert.match(label('source'),/optional/i);assert.deepEqual(f.changes,[]);
  await act(async()=>f.button('Cancel new expression and revert draft').props.onClick());
 }
 const raw='{"expression":[{"gene":"G","tissue":"blood","median_TPM":2}]}';f.externalWrite(raw);await f.render({input:raw});await act(async()=>f.button('Inspect expression row 1').props.onClick());const input=f.nodes().find(node=>node.props?.['data-tissue-expression-field']==='gene');await act(async()=>input.props.onChange({target:{value:'H'}}));await act(async()=>f.nodes().find(node=>node.props?.['data-tissue-expression-field']==='gene').props.onBlur());assert.ok(f.nodes().find(node=>node.type==='fieldset'&&node.props['aria-label']==='Expression change review'));
},{editable:true,candidateProvider:true}));

test('actual expression held identity review cannot commit after source retirement and readonly row stays copyable',()=>fixture(async f=>{
 const raw='{"expression":[{"gene":"G","tissue":"blood","median_TPM":2,"source":"DECLARED ONLY"}]}';f.externalWrite(raw);await f.render({input:raw});await act(async()=>f.button('Inspect expression row 1').props.onClick());const field=key=>f.nodes().find(node=>node.props?.['data-tissue-expression-field']===key);await act(async()=>field('gene').props.onChange({target:{value:'H'}}));await act(async()=>field('gene').props.onBlur());
 let release;await f.render({onCandidateInputIntent:()=>new Promise(resolve=>{release=resolve;})});let pending;await act(async()=>{pending=f.button('Confirm expression change').props.onClick();});assert.equal(typeof release,'function');
 await f.render({owner:{},sourceContext:{...f.props.sourceContext,source:'new source'},readOnly:true});await act(async()=>{release(true);await pending;});assert.deepEqual(f.changes,[]);
 await act(async()=>f.button('Inspect expression row 1').props.onClick());assert.equal(field('source').props.value,'DECLARED ONLY');assert.equal(field('source').props.readOnly,true);assert.equal(field('source').props.disabled,undefined);
},{editable:true,candidateProvider:true}));

test('actual expression deletion keeps final empty supplied array and retired literal review stays inert',()=>fixture(async f=>{
 const raw='{"expression":[{"gene":"G","tissue":"blood","median_TPM":2}]}';f.externalWrite(raw);await f.render({input:raw});await act(async()=>f.button('Inspect expression row 1').props.onClick());await act(async()=>f.button('Review expression deletion').props.onClick());const old=f.button('Confirm expression change').props.onClick;await act(async()=>f.button('Cancel change and revert expression draft').props.onClick());await act(async()=>old());assert.deepEqual(f.changes,[]);
 await act(async()=>f.button('Review expression deletion').props.onClick());await act(async()=>f.button('Confirm expression change').props.onClick());assert.deepEqual(JSON.parse(f.changes[0]).expression,[]);assert.equal(f.guard().status,'ready');
},{editable:true,candidateProvider:true}));
