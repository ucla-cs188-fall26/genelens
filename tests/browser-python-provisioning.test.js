import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolveBrowserPython} from '../problems/v4/resolve-browser-python.mjs';

test('browser Python provisioning requires an explicit absolute file and preserves its venv path',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'biolens-browser-python-'));
 try{
  const executable=join(dir,'python.exe');await writeFile(executable,'fixture; path validation only');
  assert.equal(await resolveBrowserPython(executable),executable);
  for(const invalid of [undefined,'','python.exe','py -3.13',dir,join(dir,'missing.exe')])await assert.rejects(()=>resolveBrowserPython(invalid));
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('isolated PowerShell discovery failure restores prior Python and diagnostic environment; invalid paths never discover',{skip:process.platform!=='win32'},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'biolens-launcher-finally-'));
 const executable=join(dir,'python.exe'),launcher=fileURLToPath(new URL('../problems/v4/run-partitioned-browser.ps1',import.meta.url));
 const quote=value=>"'"+value.replaceAll("'","''")+"'";
 const flags=['BIOLENS_CPU_PROFILE','BIOLENS_TIMELINE_TRACE','BIOLENS_COMMIT_TRACE','BIOLENS_LONG_FRAME_TRACE','BIOLENS_COMPOSITOR_TRACE','BIOLENS_COMPOSITOR_EXPLICIT','BIOLENS_PHASE_TRACE','BIOLENS_PHASE_TIMELINE'];
 try{
  await writeFile(executable,'fixture; never executed');
  function run(selected){
   const script=`$global:discoveryCalls=0;$global:observed=$null;$names=@(${flags.map(quote).join(',')});foreach($name in $names){[Environment]::SetEnvironmentVariable($name,'original-'+$name,'Process')};$env:BIOLENS_PYTHON='original-python';$env:BIOLENS_PROVISION_SENTINEL='untouched';function npx {$global:discoveryCalls++;$global:observed=@{python=$env:BIOLENS_PYTHON;flags=@($names | ForEach-Object {[Environment]::GetEnvironmentVariable($_,'Process')})};throw 'fixture-discovery-stop'};try {& ${quote(launcher)} -Label 'fixture' -OutputRoot ${quote(dir)} -PythonExecutable ${quote(selected)}} catch {$caught=$_.Exception.Message};@{calls=$global:discoveryCalls;observed=$global:observed;error=$caught;python=$env:BIOLENS_PYTHON;flags=@($names | ForEach-Object {[Environment]::GetEnvironmentVariable($_,'Process')});sentinel=$env:BIOLENS_PROVISION_SENTINEL} | ConvertTo-Json -Depth 5 -Compress`;
   const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{encoding:'utf8',timeout:15000});assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout.trim());
  }
  const failed=run(executable);assert.equal(failed.calls,1);assert.equal(failed.error,'fixture-discovery-stop');assert.equal(failed.observed.python,executable);assert.deepEqual(failed.observed.flags,flags.map(()=>null));assert.equal(failed.python,'original-python');assert.deepEqual(failed.flags,flags.map(name=>'original-'+name));assert.equal(failed.sentinel,'untouched');
  const invalid=run(join(dir,'missing.exe'));assert.equal(invalid.calls,0);assert.equal(invalid.python,'original-python');assert.deepEqual(invalid.flags,flags.map(name=>'original-'+name));assert.equal(invalid.sentinel,'untouched');
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('functional launcher clears all benchmark instrumentation and restores only its declared overrides',async()=>{
 const source=await readFile(new URL('../problems/v4/run-partitioned-browser.ps1',import.meta.url),'utf8');
 const flags=[...source.match(/\$diagnosticNames=@\(([^\n]+)\)/)[1].matchAll(/'(BIOLENS_[A-Z_]+)'/g)].map(match=>match[1]);
 const diagnosticSources=await Promise.all(['v4-event-timing.spec.js','v4-browser-benchmark.spec.js','helpers/input-phase-capture.js','helpers/timeline-capture.js'].map(file=>readFile(new URL('../e2e/'+file,import.meta.url),'utf8')));
 const authoritative=new Set(diagnosticSources.join('\n').match(/BIOLENS_(?:CPU_PROFILE|TIMELINE_TRACE|COMMIT_TRACE|LONG_FRAME_TRACE|COMPOSITOR_TRACE|COMPOSITOR_EXPLICIT|PHASE_TRACE|PHASE_TIMELINE)/g));
 assert.deepEqual(new Set(flags),authoritative);assert.equal(flags.length,8);
 assert.match(source,/foreach\(\$name in \$functionalResetNames\)\{\[Environment\]::SetEnvironmentVariable\(\$name,\$null,'Process'\)\}/);
 assert.match(source,/finally\s*\{[\s\S]*SetEnvironmentVariable\('BIOLENS_PYTHON',\$priorPythonOverride,'Process'\)[\s\S]*SetEnvironmentVariable\(\$name,\$priorFunctionalEnvironment\[\$name\],'Process'\)/);
 assert.doesNotMatch(source,/Remove-Item Env:/);
});
