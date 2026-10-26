import test from 'node:test';import assert from 'node:assert/strict';
import React,{act} from 'react';import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';import {transform} from 'esbuild';
const require=createRequire(import.meta.url);
const source=await readFile(new URL('../src/ImportPreview.jsx',import.meta.url),'utf8');
const body=source.slice(source.indexOf('export function ImportPreview(')).replace('return <section className="import-preview"','capture(<section className="import-preview"').replace('</section>;\n}', '</section>);return null;\n}').replace('</section>;\r\n}', '</section>);return null;\r\n}');
const moduleSource=`import React,{useState,useRef,useEffect,useMemo} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import {createImportContext,customImportBaseline,importReferenceBaseline} from ${JSON.stringify(new URL('../shared/import-source-context.js',import.meta.url).href)};
import {detectImportFormat} from ${JSON.stringify(new URL('../shared/import-detection.js',import.meta.url).href)};
import {importSourcePresentation} from ${JSON.stringify(new URL('../shared/import-source-presentation.js',import.meta.url).href)};
import {importDestinationPresentation} from ${JSON.stringify(new URL('../src/import-destination-presentation.js',import.meta.url).href)};
import {ARCHIVE_LIMITS} from ${JSON.stringify(new URL('../shared/archive-format.js',import.meta.url).href)};
import {parseImport} from ${JSON.stringify(new URL('../shared/import-format.js',import.meta.url).href)};
let capture,observed;export function setup(fn,observer){capture=fn;observed=observer;}
const parseImportInWorker=async(text,options)=>{observed(options,text);return parseImport(text,options);};
${body}`;
const {code}=await transform(moduleSource,{loader:'jsx',format:'esm'});
const {ImportPreview,setup}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
test('mounted ImportPreview passes original working baseline while browsing another contig; changed reference clears staging',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT,canvas={width:20,height:20},root=createRoot(canvas);let tree,options,submitted;
 setup(value=>tree=value,value=>options=value);
 const find=predicate=>{function visit(node){if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of [node.props?.children].flat(Infinity)){const found=visit(child);if(found)return found;}return null;}return visit(tree);};
 let props={state:{genome:'hg38',chrom:'chr2'},referenceState:{genome:'hg38',chrom:'chr1',start:0,reference:'ACGT',sequence:'TTTT'},chromosomes:[{name:'chr1',size:100},{name:'chr2',size:100}],workspaceId:'owner',revision:2,onImport:value=>submitted=value,onError:message=>assert.fail(message)};
 const render=async()=>act(async()=>root.render(React.createElement(ImportPreview,props)));
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  await act(async()=>find(n=>n.props?.['aria-label']==='Import content').props.onChange({target:{value:'##fileformat=VCFv4.5\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\nchr1\t1\tx\tA\tG\t.\tPASS\t.\n'}}));
  await act(async()=>{await find(n=>n.type==='button'&&n.props.children==='Preview import').props.onClick();});
  assert.equal(options.reference.sequence,'ACGT');assert.equal(options.reference.chrom,'chr1');
  await act(async()=>{await find(n=>n.type==='button'&&n.props['data-import-confirm']==='true').props.onClick();});
  assert.equal(submitted.preview.variants[0].referenceMatch,true);assert.match(submitted.context.referenceBaselineHash,/^[a-f0-9]{64}$/);
  props={...props,referenceState:{...props.referenceState,reference:'TCGT'}};await render();
  assert.equal(find(n=>n.type==='button'&&n.props['data-import-confirm']==='true'),null);
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});

test('mounted large-source staging bounds DOM only and retains complete worker, context, download and import source',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT,priorDocument=globalThis.document,priorCreate=URL.createObjectURL,priorRevoke=URL.revokeObjectURL;
 const canvas={width:20,height:20},root=createRoot(canvas);let tree,workerText,submitted,downloadBlob,downloadClicks=0;const errors=[];
 setup(value=>tree=value,(_options,text)=>workerText=text);
 const find=predicate=>{function visit(node){if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of [node.props?.children].flat(Infinity)){const found=visit(child);if(found)return found;}return null;}return visit(tree);};
 const button=label=>find(n=>n.type==='button'&&(label==='Import previewed data'?n.props['data-import-confirm']==='true':n.props.children===label)),content=()=>find(n=>n.props?.['aria-label']==='Import content');
 let props={state:{genome:'hg38',chrom:'chr1'},referenceState:null,chromosomes:[{name:'chr1',size:100000}],workspaceId:'full-source',revision:1,onImport:value=>submitted=value,onError:message=>errors.push(message)};
 const render=async()=>act(async()=>root.render(React.createElement(ImportPreview,props)));
 const original='>complete-original\n'+'ACGT'.repeat(18000)+'\n',replacement='>replacement\n'+'TGCA'.repeat(18000)+'\n';
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  await act(async()=>content().props.onChange({target:{value:original}}));
  assert.equal(content().props.readOnly,true);assert.equal(content().props.wrap,'off');assert.equal(content().props.value.length,65536);
  await act(async()=>content().props.onChange({target:{value:'silently-edit-prefix'}}));assert.equal(content().props.value,original.slice(0,65536));
  await act(async()=>button('Preview import').props.onClick());assert.equal(workerText,original);
  await act(async()=>button('Import previewed data').props.onClick());assert.equal(submitted.text,original);assert.equal(submitted.preview.sequences[0].sequence,'ACGT'.repeat(18000));
  const expected=await import('../shared/import-source-context.js');const context=await expected.createImportContext({workspaceId:props.workspaceId,revision:props.revision,assembly:'hg38',contigs:{chr1:100000},format:'fasta',name:'Imported data',text:original,reference:null});assert.equal(submitted.context.textHash,context.textHash);
  URL.createObjectURL=blob=>{downloadBlob=blob;return 'blob:complete-source';};URL.revokeObjectURL=()=>{};globalThis.document={createElement:()=>({click(){downloadClicks++;}})};
  button('Download complete original import source').props.onClick();assert.equal(await downloadBlob.text(),original);assert.equal(downloadClicks,1);
  await act(async()=>find(n=>n.props?.['aria-label']==='Import name').props.onChange({target:{value:'Changed full source name'}}));assert.equal(button('Import previewed data'),null);
  await act(async()=>button('Preview import').props.onClick());await act(async()=>button('Import previewed data').props.onClick());assert.equal(submitted.name,'Changed full source name');assert.equal(submitted.context.name,'Changed full source name');assert.equal(submitted.text,original);
  props={...props,revision:2};await render();assert.equal(button('Import previewed data'),null);
  await act(async()=>find(n=>n.props?.['aria-label']==='Import staging area').props.onDrop({preventDefault(){},dataTransfer:{files:[{},{}]}}));assert.match(errors.at(-1),/one file at a time/);assert.equal(content().props.value,original.slice(0,65536));
  await act(async()=>find(n=>n.props?.['aria-label']==='Choose import file').props.onChange({target:{files:[{size:replacement.length,text:async()=>replacement}]}}));assert.equal(content().props.value,replacement.slice(0,65536));
  await act(async()=>button('Preview import').props.onClick());assert.equal(workerText,replacement);
  const nativeFileInput={value:'C:\\fakepath\\same-original.fa'};find(n=>n.props?.['aria-label']==='Choose import file').props.ref.current=nativeFileInput;
  let finishRead,pendingRead;const delayed=new Promise(resolve=>finishRead=resolve);
  await act(async()=>{pendingRead=find(n=>n.props?.['aria-label']==='Choose import file').props.onChange({target:{files:[{size:replacement.length,text:()=>delayed}]}});});
  await act(async()=>button('Clear import source').props.onClick());assert.equal(nativeFileInput.value,'');assert.equal(content().props.value,'');assert.equal(content().props.readOnly,false);assert.equal(button('Import previewed data'),null);
  await act(async()=>{finishRead(replacement);await pendingRead;});assert.equal(content().props.value,'');
  await act(async()=>find(n=>n.props?.['aria-label']==='Choose import file').props.onChange({target:{files:[{size:replacement.length,text:async()=>replacement}]}}));
  await act(async()=>button('Preview import').props.onClick());assert.equal(workerText,replacement);assert.equal(content().props.readOnly,true);
  await act(async()=>button('Clear import source').props.onClick());assert.equal(nativeFileInput.value,'');assert.equal(content().props.value,'');
  await act(async()=>content().props.onChange({target:{value:'>small\nACGT\n'}}));assert.equal(content().props.readOnly,false);assert.equal(content().props.value,'>small\nACGT\n');
 }finally{await act(async()=>root.unmount());URL.createObjectURL=priorCreate;URL.revokeObjectURL=priorRevoke;if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});

test('mounted import staging claims synchronously before React saving render and reports input intent without replacing captured source',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT,canvas={width:20,height:20},root=createRoot(canvas);let tree,release,submitted,intents=0,calls=0;
 setup(value=>tree=value,()=>{});
 const find=predicate=>{function visit(node){if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of [node.props?.children].flat(Infinity)){const found=visit(child);if(found)return found;}return null;}return visit(tree);};
 const button=label=>find(n=>n.type==='button'&&(label==='Import previewed data'?n.props['data-import-confirm']==='true':n.props.children===label)),props={state:{genome:'custom',chrom:'sequence',start:0,sequence:'ACGT'},referenceState:null,chromosomes:[],workspaceId:'claim-import',revision:1,onInputIntent:()=>{intents++;},onError:message=>assert.fail(message),onImport:value=>{calls++;submitted=value;return new Promise(resolve=>{release=resolve;});}};
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(ImportPreview,props)));
  await act(async()=>find(n=>n.props?.['aria-label']==='Import content').props.onChange({target:{value:'>one\nACGT\n'}}));await act(async()=>button('Preview import').props.onClick());assert.equal(intents,1);
  const submit=button('Import previewed data').props.onClick;let first;await act(async()=>{first=submit();void submit();});assert.equal(calls,1);assert.equal(button('Import previewed data').props.disabled,true);assert.equal(submitted.text,'>one\nACGT\n');
  await act(async()=>{release();await first;});assert.equal(button('Import previewed data').props.disabled,false);
  await act(async()=>find(n=>n.props?.['aria-label']==='Import name').props.onChange({target:{value:'New input'}}));assert.equal(intents,2);assert.equal(submitted.name,'Imported data');
  await act(async()=>button('Preview import').props.onClick());await act(async()=>root.render(React.createElement(ImportPreview,{...props,pending:true})));assert.equal(button('Import previewed data').props.disabled,true);await act(async()=>button('Import previewed data').props.onClick());assert.equal(calls,1);
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
