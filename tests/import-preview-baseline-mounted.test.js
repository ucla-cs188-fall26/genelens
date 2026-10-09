import test from 'node:test';import assert from 'node:assert/strict';
import React,{act} from 'react';import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';import {transform} from 'esbuild';
const require=createRequire(import.meta.url);
const source=await readFile(new URL('../src/WorkspaceTools.jsx',import.meta.url),'utf8');
const body=source.slice(source.indexOf('export function ImportPreview('),source.indexOf('export function FeatureList(')).replace('return <section className="import-preview"','capture(<section className="import-preview"').replace('</section>;\n}', '</section>);return null;\n}').replace('</section>;\r\n}', '</section>);return null;\r\n}');
const moduleSource=`import React,{useState,useRef,useEffect,useMemo} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import {createImportContext,customImportBaseline,importReferenceBaseline} from ${JSON.stringify(new URL('../shared/import-source-context.js',import.meta.url).href)};
import {detectImportFormat} from ${JSON.stringify(new URL('../shared/import-detection.js',import.meta.url).href)};
import {parseImport} from ${JSON.stringify(new URL('../shared/import-format.js',import.meta.url).href)};
let capture,observed;export function setup(fn,observer){capture=fn;observed=observer;}
const parseImportInWorker=async(text,options)=>{observed(options);return parseImport(text,options);};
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
  await act(async()=>{await find(n=>n.type==='button'&&n.props.children==='Import previewed data').props.onClick();});
  assert.equal(submitted.preview.variants[0].referenceMatch,true);assert.match(submitted.context.referenceBaselineHash,/^[a-f0-9]{64}$/);
  props={...props,referenceState:{...props.referenceState,reference:'TCGT'}};await render();
  assert.equal(find(n=>n.type==='button'&&n.props.children==='Import previewed data'),null);
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
