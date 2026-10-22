import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';

const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
// Actual static import declarations, never words inside strings/comments.
// Fixtures may supply their already-canonical context URL, not duplicate it.
export function actualJsxCompiler({aliases=new Map()}={}){
 const modules=new Map();
 async function compile(url){if(aliases.has(url.href))return aliases.get(url.href);if(modules.has(url.href))return modules.get(url.href);const pending=(async()=>{let source=await readFile(url,'utf8');const imports=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(node=>node.type==='ImportDeclaration'),replacements=[];for(const node of imports){const specifier=node.source.value,target=specifier.startsWith('.')?new URL(specifier,url):null,href=target?(aliases.get(target.href)??(target.pathname.endsWith('.jsx')?await compile(target):target.href)):specifier.startsWith('node:')?specifier:pathToFileURL(require.resolve(specifier)).href;replacements.push({start:node.source.start,end:node.source.end,href});}for(const replacement of replacements.sort((a,b)=>b.start-a.start))source=source.slice(0,replacement.start)+JSON.stringify(replacement.href)+source.slice(replacement.end);const {code}=await transform(source,{loader:'jsx',format:'esm'});return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');})();modules.set(url.href,pending);return pending;}
 return compile;
}
