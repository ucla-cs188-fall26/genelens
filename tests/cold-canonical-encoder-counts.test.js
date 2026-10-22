import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

// Counts/stage ownership only. No timing, locale warmup, benchmark subprocess,
// optimization proposal or claim of new byte-compatibility coverage.
const analysisURL=new URL('../shared/analysis-run.js',import.meta.url),codecURL=new URL('../shared/editor-draft-codec.js',import.meta.url);
async function pinned(url,expected){
 const source=(await readFile(url,'utf8')).replace(/\r\n/g,'\n'),bytes=Buffer.from(source);
 assert.equal(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),expected,`Review source before updating pin: ${url.pathname}`);return source;
}
function rebase(source,url,replacements={}){
 const require=createRequire(url);
 return source.replace(/^import (.+?) from (['"])([^'"]+)\2;/gm,(original,binding,quote,name)=>{
  if(name.startsWith('node:'))return original;
  const target=replacements[name]??(name.startsWith('.')?new URL(name,url).href:pathToFileURL(require.resolve(name)).href);
  return `import ${binding} from ${JSON.stringify(target)};`;
 });
}
const moduleURL=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');

test('cold actual sync encoder constructs comparator once inside canonical stage and stringifies one large body per edit',async t=>{
 // Unique module identities reset only module-local comparator state. Actual
 // function bodies and codec imports remain unchanged; setup never calls them.
 const analysisSource=await pinned(analysisURL,'e03e293f1a291345820116a7ac389cb6eb07e3a3'),codecSource=await pinned(codecURL,'6e480c2e1d723fe180741cb0523e799161a90e6a');
 const coldAnalysis=moduleURL(rebase(analysisSource,analysisURL))+'#cold-canonical-count-proof';
 const coldCodec=moduleURL(rebase(codecSource,codecURL,{'./analysis-run.js':coldAnalysis}))+'#cold-codec-count-proof';
 const originalCollator=Object.getOwnPropertyDescriptor(Intl,'Collator'),originalStringify=Object.getOwnPropertyDescriptor(JSON,'stringify'),NativeCollator=Intl.Collator,nativeStringify=JSON.stringify;
 let stage='module-import';const constructors=[],comparisons=[],stringifies=[],encoded=[],inputs=[],perEncodeComparisons=[];let codec,canonicalInput;
 const CountingCollator=new Proxy(NativeCollator,{construct(target,args,newTarget){
  constructors.push({stage,arguments:args.length});
  const collator=Reflect.construct(target,args,newTarget===CountingCollator?target:newTarget);let wrapped;
  return new Proxy(collator,{get(object,key){
   if(key!=='compare')return Reflect.get(object,key,object);
   if(!wrapped){const compare=Reflect.get(object,key,object);wrapped=(...values)=>{comparisons.push(stage);return Reflect.apply(compare,undefined,values);};}
   return wrapped;
  }});
 }});
 try{
  Object.defineProperty(Intl,'Collator',{...originalCollator,value:CountingCollator});
  Object.defineProperty(JSON,'stringify',{...originalStringify,value:function(value,...args){stringifies.push({stage,body:value?.schema==='biolens-editor-draft/2',integrity:value?.algorithm==='SHA-256'});return Reflect.apply(nativeStringify,this,[value,...args]);}});
  ({canonicalInput}=await import(coldAnalysis));codec=await import(coldCodec);
  assert.equal(constructors.length,0,'module import must not prewarm the comparator');
  const keys=['z','a','Z','A','\u00e9','e\u0301','10','2','01','\u4e2d','\ud83d\ude00','constructor','__proto__'];
  const base='ACGT'.repeat(25000);
  for(let edit=0;edit<2;edit++){
   const sequence=(edit?'C':'T')+base.slice(1),metadata=Object.fromEntries(keys.map((key,index)=>[key,{z:index,a:[null,true,{'\u00e9':1,'e\u0301':2}]}]));
   const draft={sequence,parentSequence:base,metadata,journal:{baseSequence:base,baseRevision:4,source:{genome:'custom',chrom:'cold-count',start:0},operations:[{id:'edit-'+edit,payload:{start:0,end:1,sequence:sequence[0]},expectedSequence:base,nextSequence:sequence}]}};
   const before={constructors:constructors.length,comparisons:comparisons.length,stringifies:stringifies.length};stage='before-encode';
   const raw=codec.encodeEditorDraftSync(draft,{observe:label=>{stage=label;}});
   encoded.push(raw);inputs.push(draft);
   const calls=stringifies.slice(before.stringifies);
   assert.deepEqual(calls,[{stage:'editor-codec-canonical-begin',body:true,integrity:false},{stage:'editor-codec-envelope-begin',body:false,integrity:true}]);
   assert.ok(comparisons.length>before.comparisons);assert.ok(comparisons.slice(before.comparisons).every(label=>label==='editor-codec-canonical-begin'));
   perEncodeComparisons.push(comparisons.length-before.comparisons);
   assert.equal(constructors.length,1);assert.equal(constructors.length-before.constructors,edit===0?1:0);
  }
  assert.deepEqual(constructors,[{stage:'editor-codec-canonical-begin',arguments:0}]);
  assert.equal(perEncodeComparisons[0],perEncodeComparisons[1],'same key structure still sorts on each invocation, while constructor is reused');
  // An explicit subsequent canonical call also reuses this exact cold module's
  // comparator, not a warm unrelated module imported elsewhere by a dependency.
  stage='direct-canonical';const count=stringifies.length;const direct=canonicalInput({z:1,a:{'\u00e9':1,'e\u0301':2}});
  assert.equal(stringifies.length,count+1);assert.equal(constructors.length,1);assert.ok(direct.startsWith('{'));
 }finally{
  Object.defineProperty(Intl,'Collator',originalCollator);Object.defineProperty(JSON,'stringify',originalStringify);
 }
 // Legacy comparison is deliberately AFTER the cold observation, never setup.
 const legacy=value=>nativeStringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
 for(const [index,draft] of inputs.entries()){
  const body=codec.prepareEditorDraftBody(draft),canonical=legacy(body),digest=createHash('sha256').update(new TextEncoder().encode(canonical)).digest('hex');
  assert.equal(encoded[index],`${canonical.slice(0,-1)},"integrity":${nativeStringify({algorithm:'SHA-256',digest})}}`);
  assert.equal(JSON.parse(encoded[index]).integrity.digest,digest);assert.equal(draft.sequence.length,100000);
 }
 t.diagnostic(`Cold constructor count=${constructors.length}; measured encoder calls=${encoded.length}; comparison calls=${comparisons.filter(label=>label==='editor-codec-canonical-begin').length}; globals restored; no timings measured.`);
});
