param([switch]$PrepareOnly,[switch]$Prepared)
$ErrorActionPreference='Stop'
$repo='C:\Safe Room\Code\BioLens Example';$capture='D:\BioLens-Verification-Archive\captures\v4-full-Die-LOHg-fb65e12';$snapshot=Join-Path $capture 'snapshot';$commit='fb65e12dc33d564d861892fcb1cc962893f38843'
& git -C $repo diff --quiet $commit -- src shared server e2e package.json package-lock.json vite.config.js playwright.config.js
if($LASTEXITCODE){throw 'Production/test source differs from frozen build source'}
if(Get-NetTCPConnection -LocalPort 3114 -State Listen -ErrorAction SilentlyContinue){throw 'Isolated port occupied'}
if(!$Prepared){
if(Test-Path -LiteralPath $capture){throw 'Capture already exists; no overwrite.'}
New-Item -ItemType Directory -Path $capture,$snapshot,(Join-Path $capture 'temp')|Out-Null
& git -C $repo archive --format=tar "--output=$(Join-Path $capture 'runtime.tar')" $commit
if($LASTEXITCODE){throw 'Archive failed'}
& tar -xf (Join-Path $capture 'runtime.tar') -C $snapshot
if($LASTEXITCODE){throw 'Extraction failed'}
Copy-Item -LiteralPath (Join-Path $repo 'dist') -Destination (Join-Path $snapshot 'dist') -Recurse
New-Item -ItemType Junction -Path (Join-Path $snapshot 'node_modules') -Target (Join-Path $repo 'node_modules')|Out-Null
}
$names=@('TEMP','TMP','BIOLENS_DATA','BIOLENS_PYTHON','BIOLENS_ACK_MODE','BIOLENS_E2E_ACK_MODE','BIOLENS_BENCHMARK_STRAND','BIOLENS_E2E_PRODUCTION','BIOLENS_E2E_PORT','PLAYWRIGHT_JSON_OUTPUT_FILE','BIOLENS_NATIVE_GPU','BIOLENS_CPU_PROFILE','BIOLENS_TIMELINE_TRACE','BIOLENS_COMMIT_TRACE','BIOLENS_LONG_FRAME_TRACE','BIOLENS_COMPOSITOR_TRACE','BIOLENS_COMPOSITOR_EXPLICIT','BIOLENS_PHASE_TRACE','BIOLENS_PHASE_TIMELINE','BIOLENS_MIXED_DURATION_MS','BIOLENS_MIXED_CYCLES','BIOLENS_MIXED_PACE_MS')
$prior=@{};foreach($name in $names){$prior[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$ownedProcessIds=[Collections.Generic.HashSet[int]]::new()
$fullExit=0
function Remember-OwnedProcesses{
 $all=@(Get-CimInstance Win32_Process);$changed=$true
 while($changed){$changed=$false;foreach($process in $all){if($process.ProcessId -ne $PID -and ($process.ParentProcessId -eq $PID -or $ownedProcessIds.Contains([int]$process.ParentProcessId) -or ($process.CommandLine -and $process.CommandLine.Contains($snapshot)))){if($ownedProcessIds.Add([int]$process.ProcessId)){$changed=$true}}}}
}
Push-Location $snapshot
try{
 foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$null,'Process')}
 $env:TEMP=Join-Path $capture 'temp';$env:TMP=$env:TEMP;$env:BIOLENS_PYTHON=Join-Path $repo '.venv\Scripts\python.exe';$env:BIOLENS_E2E_PRODUCTION='1';$env:BIOLENS_E2E_PORT='3114'
 & $env:BIOLENS_PYTHON -c 'import sys,sklearn; print(sys.executable,sklearn.__version__)'
 if($LASTEXITCODE){throw 'Python preflight failed'}
 $assetHashes=@{}
 foreach($asset in @('index-Die-LOHg.js','GenomeScene-BilEXgeV.js','import-worker-CXdI3Ih_.js')){
  $rootHash=(Get-FileHash -LiteralPath (Join-Path $repo "dist/assets/$asset") -Algorithm SHA256).Hash
  $snapshotHash=(Get-FileHash -LiteralPath (Join-Path $snapshot "dist/assets/$asset") -Algorithm SHA256).Hash
  if($rootHash -ne $snapshotHash){throw "Matching asset bytes differ: $asset"};$assetHashes[$asset]=$snapshotHash
 }
 $sourceHashes=@{}
 $sourceFiles=@(& git -C $repo ls-tree -r --name-only $commit -- src shared server e2e package.json package-lock.json vite.config.js playwright.config.js)
 foreach($file in $sourceFiles){
  $expected=(& git -C $repo rev-parse "${commit}:$file").Trim()
  $actual=(& git -C $repo hash-object "--path=$file" (Join-Path $snapshot $file)).Trim()
  if($expected -ne $actual){throw "Frozen source differs from committed blob: $file"}
  $sourceHashes[$file]=@{gitBlob=$actual;rawSha256=(Get-FileHash -LiteralPath (Join-Path $snapshot $file) -Algorithm SHA256).Hash}
 }
 $env:PLAYWRIGHT_JSON_OUTPUT_FILE=Join-Path $capture 'full-discovery.json'
 if(!$Prepared){if(Test-Path -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE){throw 'Discovery evidence exists'};& npx playwright test --list --reporter=json|Out-Null;if($LASTEXITCODE){throw 'Discovery failed'}}
 $manifest=Get-Content -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE -Raw|ConvertFrom-Json
 $specs=[Collections.Generic.List[object]]::new()
 function Collect-Specs($suite){foreach($spec in $suite.specs){$specs.Add($spec)};foreach($child in $suite.suites){Collect-Specs $child}}
 Collect-Specs $manifest
 if($specs.Count -ne 536 -or @($specs|Group-Object file).Count -ne 127 -or @($specs|Group-Object id|Where-Object Count -ne 1).Count){throw 'Authoritative discovery mismatch'}
 $parts=[Collections.Generic.List[object]]::new();$files=@();$ids=@();$count=0
 foreach($group in ($specs|Group-Object file|Sort-Object Name)){
  if($count -gt 0 -and $count+$group.Count -gt 24){$parts.Add(@{files=$files;ids=$ids;count=$count});$files=@();$ids=@();$count=0}
  $files+=('e2e/'+$group.Name);$ids+=@($group.Group|ForEach-Object id);$count+=$group.Count
  if($count -ge 24){$parts.Add(@{files=$files;ids=$ids;count=$count});$files=@();$ids=@();$count=0}
 }
 if($count){$parts.Add(@{files=$files;ids=$ids;count=$count})}
 $planned=@($parts|ForEach-Object {$_.ids});$actual=@($specs|ForEach-Object id)
 if($planned.Count -ne 536 -or @($planned|Group-Object|Where-Object Count -ne 1).Count -or @(Compare-Object $actual $planned).Count){throw 'Partition IDs mismatch'}
 $plan=@{runtimeCommit=$commit;parts=@($parts);cases=536;files=127;maxCasesTarget=24;wholeFileExceptions=@($parts|Where-Object count -gt 24);sourceEol='Git archive CRLF normalized by Git clean filters; every source blob checked';assets=$assetHashes;sources=$sourceHashes;diagnostics='all8OFF';renderer='functionalSwiftShader';ack='original defaults, override unset'}
 if(!$Prepared){$plan|ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $capture 'plan.json') -Encoding UTF8}else{
  $priorPlan=Get-Content -LiteralPath (Join-Path $capture 'plan.json') -Raw|ConvertFrom-Json
  if($priorPlan.runtimeCommit -ne $commit -or $priorPlan.cases -ne 536 -or $priorPlan.files -ne 127 -or $priorPlan.parts.Count -ne $parts.Count){throw 'Prepared plan identity mismatch'}
  for($i=0;$i -lt $parts.Count;$i++){if(@(Compare-Object $priorPlan.parts[$i].ids $parts[$i].ids).Count){throw 'Prepared partition identity changed'}}
  foreach($asset in $assetHashes.Keys){if($priorPlan.assets.$asset -ne $assetHashes[$asset]){throw 'Prepared assets changed'}}
  foreach($file in $sourceHashes.Keys){if($priorPlan.sources.$file.gitBlob -ne $sourceHashes[$file].gitBlob -or $priorPlan.sources.$file.rawSha256 -ne $sourceHashes[$file].rawSha256){throw 'Prepared source changed'}}
 }
 Write-Output "PRELAUNCH exact536/127 plan$($parts.Count) parts counts=$((@($parts|ForEach-Object count))-join ',') runtime=$commit root=$capture"
 $partition=0
 foreach($part in $parts){
  $partition++;$env:PLAYWRIGHT_JSON_OUTPUT_FILE=Join-Path $capture ('part'+$partition+'-discovery.json');$caseFiles=[string[]]$part.files
  if(!$Prepared){if(Test-Path -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE){throw 'Partition discovery exists'};& npx playwright test @caseFiles --list --reporter=json|Out-Null;if($LASTEXITCODE){throw 'Partition discovery failed'}}
  $selected=Get-Content -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE -Raw|ConvertFrom-Json
  $savedSpecs=$specs;$specs=[Collections.Generic.List[object]]::new();Collect-Specs $selected;$selectedIds=@($specs|ForEach-Object id);$specs=$savedSpecs
  if($selectedIds.Count -ne $part.count -or @($selectedIds|Group-Object|Where-Object Count -ne 1).Count -or @(Compare-Object $selectedIds $part.ids).Count){throw 'Selected manifest mismatch'}
 }
 if($PrepareOnly){Write-Output 'PREPARED ONLY: no browser/server launched';return}
 & git -C $repo diff --quiet $commit -- src shared server e2e package.json package-lock.json vite.config.js playwright.config.js
 if($LASTEXITCODE){throw 'Production/test source changed before launch'}
 if(Get-NetTCPConnection -LocalPort 3114 -State Listen -ErrorAction SilentlyContinue){throw 'Owned port is occupied'}
 $index=0;$failed=@()
 foreach($part in $parts){
  $index++;$env:BIOLENS_DATA=Join-Path $capture ('data-part'+$index);$env:PLAYWRIGHT_JSON_OUTPUT_FILE=Join-Path $capture ('part'+$index+'-report.json')
  if((Test-Path -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE)-or(Test-Path -LiteralPath (Join-Path $capture ('part'+$index)))){throw 'Existing partition evidence; no overwrite'}
  Write-Output "START partition$index/$($parts.Count) cases=$($part.count) files=$($part.files -join ',')"
  $caseFiles=[string[]]$part.files
  & npx playwright test @caseFiles --retries=0 --trace=on '--reporter=line,json' "--output=$(Join-Path $capture ('part'+$index))"
  $code=$LASTEXITCODE;if($code){$failed+=$index};Write-Output "TERMINAL partition$index exit=$code"
 }
 Write-Output "FULL TERMINAL cases536 failedparts=$($failed -join ',')"
 if($failed.Count){$fullExit=1}
}finally{
 Remember-OwnedProcesses
 foreach($ownedId in $ownedProcessIds){$process=Get-CimInstance Win32_Process -Filter "ProcessId=$ownedId" -ErrorAction SilentlyContinue;if($process){Stop-Process -Id $ownedId -ErrorAction SilentlyContinue}}
 $listeners=@(Get-NetTCPConnection -LocalPort 3114 -State Listen -ErrorAction SilentlyContinue)
 if($listeners.Count){Write-Output 'CLEANUP ERROR: listener remains; no unproven process will be killed'}else{Write-Output 'OWNED PORT CLEAN'}
 Pop-Location;foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$prior[$name],'Process')};Write-Output 'ENVIRONMENT RESTORED'
}
if(!$PrepareOnly){exit $fullExit}
