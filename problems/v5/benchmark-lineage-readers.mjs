import {readFile as callbackReadFile,readFileSync} from 'node:fs';
import {readFile,readdir,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
const root=process.argv[4]?path.resolve(process.argv[4]):fileURLToPath(new URL('../../',import.meta.url));
const {LINEAGE_INPUTS}=await import(pathToFileURL(path.join(root,'server/build-lineage.js')));
const {buildLineageAsync}=await import(pathToFileURL(path.join(root,'server/build-lineage-async.js')));
const {orderedLineageReads}=await import(pathToFileURL(path.join(root,'server/ordered-lineage-reads.js')));

// Observation only. Actual source bytes, original manifest rules and original
// four-active/eight-pending mechanism; no application identity or limit change.
const names=[];
async function visit(relative){
 let children;try{children=await readdir(path.join(root,relative),{withFileTypes:true});}catch(error){if(error.code==='ENOENT')return;throw error;}
 for(const child of children){if(child.isSymbolicLink()||child.name==='__pycache__'||child.name==='node_modules')continue;const name=relative+'/'+child.name;if(child.isDirectory())await visit(name);else if(/\.(?:js|jsx|mjs|py|css|json)$/.test(name))names.push(name);}
}
for(const relative of LINEAGE_INPUTS.roots)await visit(relative);
for(const name of LINEAGE_INPUTS.files){try{await stat(path.join(root,name));names.push(name);}catch(error){if(error.code!=='ENOENT')throw error;}}
names.sort();const [selected,expected]=process.argv.slice(2);
if(selected&&(!['promises','callback','synchronous'].includes(selected)||!/^[a-f0-9]{64}$/.test(expected??'')))throw Error('Invalid controlled reader experiment.');
const reference=selected?{sourceFiles:names.length,sourceTreeSha256:expected}:await buildLineageAsync(root);
if(reference.sourceFiles!==names.length)throw Error('Original manifest count mismatch.');
const readers={promises:name=>readFile(path.join(root,name)),callback:name=>new Promise((resolve,reject)=>callbackReadFile(path.join(root,name),(error,bytes)=>error?reject(error):resolve(bytes))),synchronous:name=>readFileSync(path.join(root,name))};
const results=[];
for(const mechanism of selected?[selected]:['promises','callback','synchronous','synchronous','callback','promises','callback','promises','synchronous']){
 const hash=createHash('sha256'),start=performance.now();let bytes=0;
 await orderedLineageReads(names,readers[mechanism],(name,value)=>{bytes+=value.length;hash.update(name+'\0'+value.length+'\0');hash.update(value);});
 const digest=hash.digest('hex');if(digest!==reference.sourceTreeSha256)throw Error('Original complete source digest mismatch.');
 results.push({mechanism,elapsedMs:performance.now()-start,files:names.length,bytes,matchesOriginalDigest:true});
}
console.log(JSON.stringify({observationOnly:true,scope:selected?'single source-reader pass with parent-verified complete identity; not application startup':'same-process warm source-reader comparison; not a startup deadline or full-contention result',activeLimit:4,pendingLimit:8,results}));
