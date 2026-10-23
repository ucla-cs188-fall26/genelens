import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
export async function tutorialAppBridgeSource(){
 const source=await readFile(new URL('../../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),declarations=new Map(),functions=[],expressions=[];
 function walk(node){if(!node||typeof node!=='object')return;
  if(node.type==='VariableDeclarator'&&node.id.type==='Identifier'){if(!declarations.has(node.id.name))declarations.set(node.id.name,[]);declarations.get(node.id.name).push(node);}
  if(node.type==='FunctionDeclaration'&&node.id?.name==='openTutorial')functions.push(node);
  if(node.type==='JSXExpressionContainer'&&source.slice(node.start,node.end).includes('<TutorialWindow '))expressions.push(node.expression);
  for(const [key,value]of Object.entries(node))if(key!=='loc'){if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}
 }walk(ast);
 const names=['workspaceRoot','surfaceSession','surfaceGeneration','surfaceActor','surfaceWorkspace','tutorialWindowOwner','ownedTutorial','tutorialOpen','tutorialCollapsed'];
 const body=names.map(name=>{const rows=declarations.get(name);assert.equal(rows?.length,1,`unique actual App ${name}`);return 'const '+source.slice(rows[0].start,rows[0].end)+';';}).join('\n');
 assert.equal(functions.length,1,'actual App opener, not a fixture substitute');
 assert.match(source.slice(functions[0].start,functions[0].end),/return ownedTutorial\.open\(\)/);
 assert.ok(ast.program.body.some(node=>node.type==='ImportDeclaration'&&node.source.value==='./use-owned-tutorial-window.js'),'actual App imports owned hook');
 expressions.sort((a,b)=>(a.end-a.start)-(b.end-b.start));assert.ok(expressions.length,'actual guide conditional expression');
 return {body:body+'\n'+source.slice(functions[0].start,functions[0].end),element:source.slice(expressions[0].start,expressions[0].end)};
}
