import React from 'react';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url);
// Actual leaf hooks/register/ownership run inside parent fixtures. Only its DOM
// output is discarded, consistent with those fixtures' captured native hosts.
export async function compileRarePreparationHooks(){
 const file=new URL('../../src/RareResearchPreparationFields.jsx',import.meta.url);
 let source=await readFile(file,'utf8');
 source=source.replace(/from (['"])react\1/g,`from '${pathToFileURL(require.resolve('react')).href}'`).replace(/from (['"])(\.\.?\/[^'"]+\.js)\1/g,(_,quote,path)=>`from '${new URL(path,file).href}'`)
 .replace('return <fieldset','return void(<fieldset').replace('</fieldset>;','</fieldset>);');
 const {code}=await transform(source,{loader:'jsx',format:'esm'});
 return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
}
export async function compileTissuePreviewHooks(){
 const file=new URL('../../src/TissuePreparationPreview.jsx',import.meta.url);
 let source=await readFile(file,'utf8');
 source=source.replace(/from (['"])react\1/g,`from '${pathToFileURL(require.resolve('react')).href}'`).replace(/from (['"])(\.\.?\/[^'"]+\.js)\1/g,(_,quote,path)=>`from '${new URL(path,file).href}'`)
 .replace('onDraftStateChange})','onDraftStateChange,__fixtureCapture})')
 .replace('return <section','__fixtureCapture?.(<section').replace(/<\/section>;\r?\n}/,'</section>);return null;\n}');
 const {code}=await transform(source,{loader:'jsx',format:'esm'});
 return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
}
export async function compileNanoporePreparationHooks(){
 const file=new URL('../../src/NanoporePreparation.jsx',import.meta.url);
 let source=await readFile(file,'utf8');
 source=source.replace(/from (['"])react\1/g,`from '${pathToFileURL(require.resolve('react')).href}'`).replace(/from (['"])(\.\.?\/[^'"]+\.js)\1/g,(_,quote,path)=>`from '${new URL(path,file).href}'`)
 .replace('onDraftStateChange})','onDraftStateChange,__fixtureCapture})')
 .replace('return <section','__fixtureCapture?.(<section').replace(/<\/section>;\r?\n}/,'</section>);return null;\n}');
 const {code}=await transform(source,{loader:'jsx',format:'esm'});
 return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
}
export function renderRarePreparation(tree,captureTissue,captureNanopore){
 function find(node){
  if(!node||typeof node!=='object')return null;
  if(['RareResearchPreparationFields','TissuePreparationPreview','NanoporePreparation'].includes(node.type?.name))return node;
  for(const child of (node.children||[]).flat(Infinity)){const found=find(child);if(found)return found;}
  return null;
 }
 const field=find(tree);return field?React.createElement(field.type,field.type.name==='TissuePreparationPreview'?{...field.props,__fixtureCapture:captureTissue}:field.type.name==='NanoporePreparation'?{...field.props,__fixtureCapture:captureNanopore}:field.props):null;
}
