import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {STARTUP_PHASES} from '../server/startup-diagnostic.js';
import path from 'node:path';

test('startup phase budget assigns five finite milestones to original lineage work',async()=>{
 assert.deepEqual(STARTUP_PHASES,['preload','lineage-begin','walk-end','hash-end','git-root-end','git-head-end','git-status-end','lineage-end','init-begin','init-end','recovery-begin','recovery-end','listen-request','listening']);
 const source=await readFile(new URL('../server/build-lineage.js',import.meta.url),'utf8');
 const ordered=["roots.forEach(visit)","markStartupStage('walk-end')","const hash=createHash", "markStartupStage('hash-end')", "git('rev-parse','--show-toplevel')", "markStartupStage('git-root-end')", "git('rev-parse','HEAD')", "markStartupStage('git-head-end')", "git('status','--porcelain'", "markStartupStage('git-status-end')"];
 let previous=-1;
 for(const text of ordered){const index=source.indexOf(text);assert.ok(index>previous,'actual ordered boundary '+text);previous=index;}
});

test('actual lineage function preserves hash inputs and conditional git failure semantics',async()=>{
 const source=await readFile(new URL('../server/build-lineage.js',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('export function buildLineage')).replace('export function','function');
 for(const mode of ['matching','other-root','head-failure']){
  const stages=[],commands=[],updates=[],reads=[];
  const read=name=>{reads.push(name);return Buffer.from(name.endsWith('package.json')?'{}{INVALID}':'payload');};
  const hash={update(value){updates.push(value);},digest(){return 'SIMULATED-DIGEST';}};
  const exec=(command,args,options)=>{commands.push({command,args,options});if(args[0]==='status')return ' M src/a.js\n';if(args[1]==='HEAD'){if(mode==='head-failure')throw Error('SIMULATED git failure');return 'SIMULATED-REV\n';}return mode==='other-root'?'/other':'/fixture';};
  const parseRead=name=>name.endsWith('package.json')?(reads.push(name),Buffer.from('{"version":"SIMULATED"}')):read(name);
  const build=Function('defaultRoot','roots','files','readdirSync','readFileSync','statSync','createHash','execFileSync','path','markStartupStage',body+';return buildLineage;')('/fixture',['src'],['package.json'],()=>[],parseRead,()=>({}),()=>hash,exec,path,stage=>stages.push(stage));
  const result=build();
  assert.deepEqual(stages,['walk-end','hash-end','git-root-end',...(mode==='matching'?['git-head-end','git-status-end']:[])]);
  assert.equal(result.sourceTreeSha256,'SIMULATED-DIGEST');assert.equal(result.sourceFiles,1);assert.equal(result.version,'SIMULATED');
  assert.equal(result.revision,mode==='matching'?'SIMULATED-REV':null);assert.equal(result.sourceDirty,mode==='matching'?true:null);
  assert.equal(reads.length,1);assert.equal(updates[0],'package.json\0'+Buffer.byteLength('{"version":"SIMULATED"}')+'\0');assert.equal(updates[1].toString(),'{"version":"SIMULATED"}');
  assert.equal(commands.length,mode==='matching'?3:mode==='head-failure'?2:1);
  assert.ok(commands.every(call=>call.command==='git'&&call.options.windowsHide===true));
 }
});
