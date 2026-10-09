// Isolated Node comparison, not browser/native-input target certification.
// Both encoders are current production code; baseline substitutes only the
// pre-optimization character-by-character depth guard, with identical limits.
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {encodeEditorDraftSync} from '../../shared/editor-draft-codec.js';
const require=createRequire(import.meta.url),url=new URL('../../shared/editor-draft-codec.js',import.meta.url);
let source=await readFile(url,'utf8');
const replacementTarget="import {checkJSONDepth} from './json-depth-bound.js';";
assert.equal(source.split(replacementTarget).length-1,1,'Baseline substitution must replace exactly one production depth-guard import.');
source=source.replace(replacementTarget,`function checkJSONDepth(raw,maximum){
  let depth=0,quoted=false,escaped=false;
  for(const character of raw){if(quoted){if(escaped)escaped=false;else if(character==='\\\\')escaped=true;else if(character==='"')quoted=false;}else if(character==='"')quoted=true;else if(character==='{'||character==='['){if(++depth>maximum)throw new Error('Draft JSON exceeds its nesting bound.');}else if(character==='}'||character===']')depth--;}
}`);
source=source.replace(/from\s+(['"])([^'"]+)\1/g,(_,quote,specifier)=>`from ${quote}${specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href}${quote}`);
const baseline=(await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).encodeEditorDraftSync;
const sequence='ACGT'.repeat(25000),next='T'+sequence.slice(1);
const draft={sequence:next,parentSequence:sequence,time:1,journal:{baseSequence:sequence,baseRevision:0,source:{genome:'custom',chrom:'synthetic',start:0},operations:[{id:'synthetic-operation',payload:{start:0,end:1,sequence:'T'},expectedSequence:sequence,nextSequence:next}]}};
assert.equal(baseline(draft),encodeEditorDraftSync(draft));
for(let i=0;i<30;i++){baseline(draft);encodeEditorDraftSync(draft);}
const times={baseline:[],structural:[]};
for(let i=0;i<200;i++)for(const name of i%2?['baseline','structural']:['structural','baseline']){
  const start=performance.now();(name==='baseline'?baseline:encodeEditorDraftSync)(draft);times[name].push(performance.now()-start);
}
const summary=Object.fromEntries(Object.entries(times).map(([name,samples])=>{samples.sort((a,b)=>a-b);return [name,{samples:samples.length,medianMs:samples[99],p95Ms:samples[189],meanMs:samples.reduce((a,b)=>a+b)/samples.length}];}));
console.log(JSON.stringify({scope:'Synthetic 100kb single-edit complete synchronous encoding, 30 warmups then 200 interleaved samples each; no storage or browser',node:process.version,platform:process.platform,outputBytes:encodeEditorDraftSync(draft).length,summary},null,2));
