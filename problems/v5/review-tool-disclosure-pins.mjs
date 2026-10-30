// Source audit only: compare the actual JSX exercised by the original disclosure
// fixture. This does not certify the rest of a panel, its owners or browser UI.
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const {parse}=createRequire(import.meta.url)('@babel/parser');
const root=fileURLToPath(new URL('../../',import.meta.url));
function walk(node,found=[]){
 if(!node||typeof node!=='object')return found;
 if(node.type)found.push(node);
 for(const value of Object.values(node)){
  if(Array.isArray(value))for(const child of value)walk(child,found);
  else if(value&&typeof value==='object')walk(value,found);
 }
 return found;
}
function exercised(source){
 return walk(parse(source,{sourceType:'module',plugins:['jsx']})).filter(node=>{
  if(node.type!=='JSXElement')return false;
  const opening=node.openingElement;
  return ['details','ToolResultDisclosure'].includes(opening.name.name)&&/Full run output|Full result and solver model|value=\{result\[k\]\}/.test(source.slice(node.start,node.end))
   ||opening.name.name==='button'&&opening.attributes.some(attribute=>attribute.name?.name==='aria-label'&&['Export research result','Export solution'].includes(attribute.value?.value));
 }).map(node=>source.slice(node.start,node.end).replace(/\r\n/g,'\n'));
}
const oldBlobs=process.argv.slice(2);
if(oldBlobs.length!==2||oldBlobs.some(value=>!/^[a-f0-9]{40}$/.test(value)))throw Error('Supply exact old ResearchPanel and OptimizationPanel Git blob SHA1s.');
const result={scope:'Three original exercised disclosure/export JSX subtrees only',panels:[]};
for(const [index,panel] of ['ResearchPanel','OptimizationPanel'].entries()){
 const old=execFileSync('git',['show',oldBlobs[index]],{cwd:root,encoding:'utf8',maxBuffer:1048576,windowsHide:true});
 const current=await readFile(new URL(`../../src/${panel}.jsx`,import.meta.url),'utf8');
 const previous=exercised(old),next=exercised(current);
 if(previous.length!==3||next.length!==3||JSON.stringify(previous)!==JSON.stringify(next))throw Error(`${panel}: original exercised JSX differs; review the change before any pin update.`);
 const bytes=Buffer.from(current.replace(/\r\n/g,'\n'));
 result.panels.push({panel,previousBlob:oldBlobs[index],currentBlob:createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),identicalSubtrees:3});
}
console.log(JSON.stringify(result,null,2));
