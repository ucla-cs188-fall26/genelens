import assert from 'node:assert/strict';
import {parse} from '@babel/parser';

// Extract the actual named declaration, without accidentally executing an
// unrelated declaration newly inserted between neighboring App functions.
export function appFunctionSource(source,name){
 const root=parse(source,{sourceType:'module',plugins:['jsx']}).program.body;
 const applications=root.filter(node=>node.type==='ExportDefaultDeclaration'&&node.declaration.type==='FunctionDeclaration'&&node.declaration.id?.name==='App');assert.equal(applications.length,1,'actual App declaration');
 const matches=applications[0].declaration.body.body.filter(node=>node.type==='FunctionDeclaration'&&node.id?.name===name);assert.equal(matches.length,1,'actual App function '+name);
 return source.slice(matches[0].start,matches[0].end);
}
