import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

for(const name of ['run-focused-regressions-frozen.ps1','run-full-census-frozen.ps1']){
 const source=await readFile(new URL('../problems/v4/'+name,import.meta.url),'utf8');
 const reporting=source.slice(source.indexOf('function Write-LauncherDiagnostic('),source.indexOf('function Save-LauncherReportingErrors{'));
 test(`${name}: every advisory sink is inside nonthrowing bounded diagnostic helper`,()=>{
  assert.match(reporting,/try\{[\s\S]*\[Console\]::Error\.WriteLine\(\$message\)[\s\S]*\[Console\]::Out\.WriteLine\(\$message\)[\s\S]*\}catch\{/);
  assert.match(reporting,/launcherReportingFailureCount\+\+/);assert.match(reporting,/Count -lt 128/);assert.match(reporting,/\[Math\]::Min\(4096,/);assert.doesNotMatch(reporting,/\bthrow\b|Stop-Process|Set-Content|\$result\s*=/);
  const rest=source.replace(reporting,'');assert.doesNotMatch(rest,/Write-Warning\b|Write-Output\b|\[Console\]::(?:Error|Out)\.WriteLine/);assert.match(rest,/ForEach-Object \{Write-LauncherDiagnostic \$_\}/);
 });
 test(`${name}: cleanup keeps exact identity gates and retains reporting uncertainty after restoration`,()=>{
  assert.match(source,/return \$current\.id -eq \$record\.id -and \$current\.parent -eq \$record\.parent -and \$current\.created -eq \$record\.created -and \$current\.command -ceq \$record\.command -and \$current\.executable -ceq \$record\.executable/);
  assert.match(source,/if\(Same-Process \$current \$record\)\{\s*Stop-Process -Id \$record\.id -ErrorAction SilentlyContinue/);assert.match(source,/elseif\(\$current\)\{\$skippedIdentity\.Add\(\$record\);Write-LauncherDiagnostic -Warning/);
  assert.match(source,/skippedIdentity=@\(\$skippedIdentity\.ToArray\(\)\)/);assert.match(source,/reportingFailureCount=\$script:launcherReportingFailureCount/);assert.match(source,/launcher-reporting-errors\.json/);assert.match(source,/Reporting failure evidence already exists; never overwrite/);assert.match(source,/hostReportingOnly=\$true;doesNotCertifyCleanup=\$true/);
  if(name==='run-focused-regressions-frozen.ps1'){
   assert.match(source,/SetEnvironmentVariable\(\$name,\$prior\[\$name\],'Process'\)[\s\S]*Write-LauncherDiagnostic 'ENVIRONMENT RESTORED'\s+try\{Save-LauncherReportingErrors\}catch\{\$result=1;Write-LauncherDiagnostic -Warning/);
   assert.match(source,/\$receiptName=if\(\$PrepareOnly\)\{'preparation-process-observations\.json'\}else\{'owned-process-observations\.json'\}/);
   assert.match(source,/Ownership receipt already exists; never overwrite/);
  }else{
   assert.match(source,/SetEnvironmentVariable\(\$name,\$prior\[\$name\],'Process'\)[\s\S]*Write-LauncherDiagnostic 'ENVIRONMENT RESTORED'\s+Save-LauncherReportingErrors/);
  }
  assert.match(source,/exit \$result/);assert.match(source,/\$result=1/);
 });
}
