import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const current=await readFile(new URL('../server/build-lineage.js',import.meta.url),'utf8');
const original=await readFile(new URL('./fixtures/build-lineage-before-single-read.txt',import.meta.url),'utf8');
const explicit=['package.json','package-lock.json','vite.config.js','ml/requirements.txt','research/pyproject.toml'];
function execute(source,{missing=[],fault=null,gitMode='matching',version='1.2.3'}={}){
 const reads=[],stats=[],commands=[],markers=[],files=new Map([
  ['src/a.js',Buffer.from('export const value=1;')],['shared/b.py',Buffer.from('value=2\n')],
  ['package.json',Buffer.from(JSON.stringify({name:'fixture',version}))],['package-lock.json',Buffer.from('LOCK\0BYTES')],
  ['vite.config.js',Buffer.from('export default {};')],['ml/requirements.txt',Buffer.from('fixture==1')],['research/pyproject.toml',Buffer.from('[project]\nname="fixture"')]
 ]);
 for(const key of missing)files.delete(key);
 const relative=name=>path.relative('/fixture',name).replaceAll('\\','/');
 const error=code=>Object.assign(Error('SIMULATED '+code),{code});
 const check=(key,operation)=>{if(fault?.key===key&&fault.operation===operation)throw error(fault.code);};
 const read=(name,encoding)=>{const key=relative(name);reads.push(key);check(key,'read');if(!files.has(key))throw error('ENOENT');const bytes=files.get(key);return encoding?bytes.toString(encoding):Buffer.from(bytes);};
 const stat=name=>{const key=relative(name);stats.push(key);check(key,'stat');if(!files.has(key))throw error('ENOENT');return {};};
 const readdir=name=>{const key=relative(name);if(key==='src'||key==='shared')return [{name:key==='src'?'a.js':'b.py',isSymbolicLink:()=>false,isDirectory:()=>false}];throw error('ENOENT');};
 const exec=(command,args,options)=>{commands.push({command,args,options});if(args[1]==='--show-toplevel')return gitMode==='other'?'/other':'/fixture';if(args[1]==='HEAD'){if(gitMode==='head-failure')throw error('GIT');return 'fixture-revision\n';}if(gitMode==='status-failure')throw error('GIT');return ' M src/a.js\n';};
 const roots=Function('return '+source.match(/const roots=(\[[^;]+\]);/)[1])(),names=Function('return '+source.match(/const files=(\[[^;]+\]);/)[1])();
 const body=source.slice(source.indexOf('export function buildLineage')).replace('export function','function');
 const build=Function('defaultRoot','roots','files','readdirSync','readFileSync','statSync','createHash','execFileSync','path','markStartupStage',body+';return buildLineage;')('/fixture',roots,names,readdir,read,stat,createHash,exec,path,stage=>markers.push(stage));
 let result,failure;try{result=build();}catch(error){failure={name:error.name,code:error.code,message:error.message};}
 return {result,failure,reads,stats,commands,markers};
}

test('single-read lineage preserves original ordered full-byte identity and git outcomes',()=>{
 for(const gitMode of ['matching','other','head-failure','status-failure'])for(const missing of [[],['ml/requirements.txt','vite.config.js']]){
  const input={gitMode,missing},before=execute(original,input),after=execute(current,input);
  assert.deepEqual(after.result,before.result);assert.deepEqual(after.failure,before.failure);assert.deepEqual(after.commands,before.commands);assert.deepEqual(after.markers,before.markers);
 }
});

test('single-read lineage reads each discovered file once and parses the hashed manifest bytes',()=>{
 const before=execute(original),after=execute(current);
 assert.equal(before.reads.filter(name=>name==='package.json').length,3);
 assert.equal(after.reads.filter(name=>name==='package.json').length,1);
 for(const name of new Set(after.reads))assert.equal(after.reads.filter(value=>value===name).length,1,name);
 assert.deepEqual(after.stats,explicit);
 assert.equal(before.reads.length-after.reads.length,6);
});

test('single-read lineage preserves meaningful read/missing/git errors without an identity cache',()=>{
 for(const input of [{missing:['package.json']},{fault:{key:'package-lock.json',operation:'read',code:'EACCES'}}]){
  assert.deepEqual(execute(current,input).failure,execute(original,input).failure);
 }
 const first=execute(current,{version:'1.0.0'}).result,second=execute(current,{version:'2.0.0'}).result;
 assert.equal(first.version,'1.0.0');assert.equal(second.version,'2.0.0');assert.notEqual(first.sourceTreeSha256,second.sourceTreeSha256);
});
