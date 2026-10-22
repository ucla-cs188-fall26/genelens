import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import {EventEmitter} from 'node:events';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {runUnitVerification,requireFullUnitScript,UNIT_COMMAND,launchNode} from './run-unit-verification.mjs';

async function fixture(run){
 const root=await mkdtemp(path.join(os.tmpdir(),'explicit-python-unit-fixture-')),repo=path.join(root,'repo'),archive=path.join(root,'archive'),python=path.join(root,'controlled-python.exe');
 try{await mkdir(repo);await mkdir(archive);await writeFile(python,'synthetic executable descriptor; never executed');await writeFile(path.join(repo,'package.json'),JSON.stringify({scripts:{test:'node --test tests/*.test.js'}}));await run({root,repo,archive,python,output:path.join(archive,'fresh')});}
 finally{await rm(root,{recursive:true,force:true});}
}
test('full unit command rejects filters or altered scripts',()=>{
 assert.deepEqual(UNIT_COMMAND,['--test','tests/*.test.js']);requireFullUnitScript({scripts:{test:'node --test tests/*.test.js'}});
 for(const test of ['node --test tests/one.test.js','node --test --test-name-pattern=x tests/*.test.js','npm test',undefined])assert.throws(()=>requireFullUnitScript({scripts:{test}}),/script changed/);
});
test('explicit interpreter and fresh archive required before launch; no fallback',async()=>fixture(async f=>{
 let calls=0;const options={archiveRoot:f.archive,launch:async()=>{calls++;return {exitCode:0,signal:null};}};
 for(const pythonExecutable of [undefined,'python',path.join(f.root,'missing.exe')])await assert.rejects(runUnitVerification({repository:f.repo,pythonExecutable,output:f.output},options));
 await assert.rejects(runUnitVerification({repository:f.repo,pythonExecutable:f.python,output:path.join(f.root,'outside')},options),/beneath/);assert.equal(calls,0);
}));
test('selected Python exact command and environment recorded; caller restored on success and output cannot be reused',async()=>fixture(async f=>{
 const before={...process.env};let calls=0;
 const launch=async(executable,args,options)=>{calls++;assert.equal(executable,process.execPath);assert.deepEqual(args,UNIT_COMMAND);assert.equal(options.cwd,f.repo);assert.equal(options.env.BIOLENS_PYTHON,f.python);assert.equal(options.env.TEMP,path.join(f.output,'temp'));assert.equal(options.env.TMP,options.env.TEMP);await options.log.write('controlled unit output\n');return {exitCode:0,signal:null};};
 const receipt=await runUnitVerification({repository:f.repo,pythonExecutable:f.python,output:f.output},{archiveRoot:f.archive,launch});assert.equal(receipt.environmentRestored,true);assert.equal(receipt.python.path,f.python);assert.equal(receipt.passed,true);assert.deepEqual({...process.env},before);assert.equal(await readFile(receipt.log,'utf8'),'controlled unit output\n');
 await assert.rejects(runUnitVerification({repository:f.repo,pythonExecutable:f.python,output:f.output},{archiveRoot:f.archive,launch}),/EEXIST/);assert.equal(calls,1);
}));
test('failed exit and launch error retain evidence and restore caller environment without retry',async()=>{
 for(const failure of ['exit','throw'])await fixture(async f=>{
  const before={...process.env};let calls=0;const original=Error('controlled launch failure');
  await assert.rejects(runUnitVerification({repository:f.repo,pythonExecutable:f.python,output:f.output},{archiveRoot:f.archive,launch:async()=>{calls++;if(failure==='throw')throw original;return {exitCode:7,signal:null};}}),failure==='throw'?error=>error===original:/verification failed/);
  assert.equal(calls,1);assert.deepEqual({...process.env},before);const receipt=JSON.parse(await readFile(path.join(f.output,'result.json'),'utf8'));assert.equal(receipt.passed,false);assert.equal(receipt.environmentRestored,true);assert.equal(receipt.exitCode,failure==='exit'?7:null);
 });
});
test('spawn error is retained but does not settle before child close',async()=>{
 const child=new EventEmitter(),original=Error('controlled spawn error');let settled=false;
 const promise=launchNode('controlled-node',['--test','tests/*.test.js'],{cwd:'controlled',env:{},log:{fd:123}},(command,args,options)=>{assert.equal(command,'controlled-node');assert.deepEqual(args,UNIT_COMMAND);assert.equal(options.windowsHide,true);assert.equal(options.shell,false);return child;});
 const observed=promise.then(()=>{settled=true;},error=>{settled=true;assert.equal(error,original);});
 child.emit('error',original);await Promise.resolve();assert.equal(settled,false);child.emit('close',-1,null);await observed;assert.equal(settled,true);
});
test('log close failure cannot leave passed receipt and cannot mask earlier launch error',async()=>{
 for(const launchFails of [false,true])await fixture(async f=>{
  const before={...process.env},closeError=Error('controlled log close failure'),launchError=Error('controlled primary launch error');
  await assert.rejects(runUnitVerification({repository:f.repo,pythonExecutable:f.python,output:f.output},{archiveRoot:f.archive,launch:async(executable,args,{log})=>{
   const close=log.close.bind(log);log.close=async()=>{await close();throw closeError;};if(launchFails)throw launchError;return {exitCode:0,signal:null};
  }}),error=>error===(launchFails?launchError:closeError));
  const receipt=JSON.parse(await readFile(path.join(f.output,'result.json'),'utf8'));assert.equal(receipt.passed,false);assert.equal(receipt.error,(launchFails?launchError:closeError).message);assert.equal(receipt.environmentRestored,true);assert.deepEqual({...process.env},before);
 });
});
