$ErrorActionPreference='Stop'
$repo='C:\Safe Room\Code\BioLens Example'
$commit='fb65e12dc33d564d861892fcb1cc962893f38843'
$capture='D:\BioLens-Verification-Archive\captures\fb65e12-tutorial-archive-v1'
$snapshot=Join-Path $capture 'snapshot'
$assets=@('index-Die-LOHg.js','GenomeScene-BilEXgeV.js','import-worker-CXdI3Ih_.js')
$cases=@('e2e/v4-adaptive-tutorial.spec.js','e2e/v4-structure-observation-archive.spec.js')
& git -C $repo diff --quiet $commit -- src shared server e2e package.json package-lock.json vite.config.js playwright.config.js
if($LASTEXITCODE){throw 'Production/test source differs from frozen HEAD'}
if(Test-Path -LiteralPath $capture){throw 'Capture exists; never overwrite or retry'}
if(Get-NetTCPConnection -LocalPort 3114 -State Listen -ErrorAction SilentlyContinue){throw 'Isolated port is occupied'}
New-Item -ItemType Directory -Path $capture,$snapshot,(Join-Path $capture 'temp'),(Join-Path $capture 'data')|Out-Null
& git -C $repo archive --format=tar "--output=$(Join-Path $capture 'runtime.tar')" $commit
if($LASTEXITCODE){throw 'Archive failed'}
& tar -xf (Join-Path $capture 'runtime.tar') -C $snapshot
if($LASTEXITCODE){throw 'Extraction failed'}
Copy-Item -LiteralPath (Join-Path $repo 'dist') -Destination (Join-Path $snapshot 'dist') -Recurse
New-Item -ItemType Junction -Path (Join-Path $snapshot 'node_modules') -Target (Join-Path $repo 'node_modules')|Out-Null
$assetHashes=@{}
foreach($asset in $assets){
 $rootHash=(Get-FileHash -LiteralPath (Join-Path $repo "dist/assets/$asset") -Algorithm SHA256).Hash
 $frozenHash=(Get-FileHash -LiteralPath (Join-Path $snapshot "dist/assets/$asset") -Algorithm SHA256).Hash
 if($rootHash -ne $frozenHash){throw 'Compiled snapshot asset differs'}
 $assetHashes[$asset]=$rootHash
}
$sourceHashes=@{}
foreach($file in @('src/import-worker.js','src/WorkspaceTools.jsx','shared/import-source-presentation.js','shared/archive-json-size.js','shared/archive-catalog.js','shared/archive-ancestors.js','shared/structure-observation-codec.js','src/App.jsx','src/AdaptiveTutorial.jsx')+$cases){
 if(!(Test-Path -LiteralPath (Join-Path $snapshot $file))){continue}
 $expected=(& git -C $repo rev-parse "${commit}:$file").Trim()
 $actual=(& git -C $repo hash-object "--path=$file" (Join-Path $snapshot $file)).Trim()
 if($actual -ne $expected){throw "Frozen source does not match Git: $file"}
 $sourceHashes[$file]=@{gitBlob=$actual;rawSha256=(Get-FileHash -LiteralPath (Join-Path $snapshot $file) -Algorithm SHA256).Hash}
}
$names=@('TEMP','TMP','BIOLENS_DATA','BIOLENS_PYTHON','BIOLENS_ACK_MODE','BIOLENS_E2E_ACK_MODE','BIOLENS_BENCHMARK_STRAND','BIOLENS_E2E_PRODUCTION','BIOLENS_E2E_PORT','PLAYWRIGHT_JSON_OUTPUT_FILE','BIOLENS_NATIVE_GPU','BIOLENS_CPU_PROFILE','BIOLENS_TIMELINE_TRACE','BIOLENS_COMMIT_TRACE','BIOLENS_LONG_FRAME_TRACE','BIOLENS_COMPOSITOR_TRACE','BIOLENS_COMPOSITOR_EXPLICIT','BIOLENS_PHASE_TRACE','BIOLENS_PHASE_TIMELINE')
$prior=@{};foreach($name in $names){$prior[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$ownedIds=[Collections.Generic.HashSet[int]]::new()
function Remember-OwnedProcesses{
 $processes=@(Get-CimInstance Win32_Process);$changed=$true
 while($changed){$changed=$false;foreach($process in $processes){if($process.ProcessId -ne $PID -and ($process.ParentProcessId -eq $PID -or $ownedIds.Contains([int]$process.ParentProcessId) -or ($process.CommandLine -and $process.CommandLine.Contains($snapshot)))){if($ownedIds.Add([int]$process.ProcessId)){$changed=$true}}}}
}
function Specs($suite){foreach($spec in $suite.specs){$spec};foreach($child in $suite.suites){Specs $child}}
Push-Location $snapshot
try{
 foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$null,'Process')}
 $env:TEMP=Join-Path $capture 'temp';$env:TMP=$env:TEMP;$env:BIOLENS_DATA=Join-Path $capture 'data';$env:BIOLENS_PYTHON=Join-Path $repo '.venv/Scripts/python.exe';$env:BIOLENS_E2E_PRODUCTION='1';$env:BIOLENS_E2E_PORT='3114'
 & $env:BIOLENS_PYTHON -c 'import sys,sklearn; print(sys.executable,sklearn.__version__)'
 if($LASTEXITCODE){throw 'Python preflight failed'}
 $env:PLAYWRIGHT_JSON_OUTPUT_FILE=Join-Path $capture 'full-discovery.json'
 & npx playwright test --list --reporter=json|Out-Null
 if($LASTEXITCODE){throw 'Full discovery failed'}
 $full=@(Specs (Get-Content -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE -Raw|ConvertFrom-Json))
 if($full.Count -ne 536 -or @($full|Group-Object id|Where-Object Count -ne 1).Count){throw 'Invalid full discovery'}
 $env:PLAYWRIGHT_JSON_OUTPUT_FILE=Join-Path $capture 'selected-discovery.json'
 & npx playwright test @cases --list --reporter=json|Out-Null
 if($LASTEXITCODE){throw 'Selected discovery failed'}
 $selected=@(Specs (Get-Content -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE -Raw|ConvertFrom-Json))
 if($selected.Count -ne 6 -or @($selected|Group-Object id|Where-Object Count -ne 1).Count -or @($selected|Where-Object {$_.id -notin $full.id}).Count){throw 'Selected six-case discovery mismatch'}
 if(@($selected|Where-Object file -eq 'v4-adaptive-tutorial.spec.js').Count -ne 2 -or @($selected|Where-Object file -eq 'v4-structure-observation-archive.spec.js').Count -ne 4){throw 'File coverage mismatch'}
 @{commit=$commit;assets=$assetHashes;sources=$sourceHashes;fullCases=$full.Count;fullFiles=@($full|Group-Object file).Count;selected=@($selected|Select-Object id,title,file,line);diagnostics='all8OFF';ack='original default';renderer='functionalSwiftShader';retries=0;trace='on';port=3114}|ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $capture 'preflight.json') -Encoding UTF8
 & git -C $repo diff --quiet $commit -- src shared server e2e package.json package-lock.json vite.config.js playwright.config.js
 if($LASTEXITCODE){throw 'Production/test source changed before launch'}
 if(Get-NetTCPConnection -LocalPort 3114 -State Listen -ErrorAction SilentlyContinue){throw 'Port occupied before launch'}
 $env:PLAYWRIGHT_JSON_OUTPUT_FILE=Join-Path $capture 'report.json'
 if((Test-Path -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE)-or(Test-Path -LiteralPath (Join-Path $capture 'part1'))){throw 'Evidence path exists'}
 Write-Output "LAUNCH frozen=$commit full=$($full.Count) selected=6 capture=$capture"
 & npx playwright test @cases --retries=0 --trace=on '--reporter=line,json' "--output=$(Join-Path $capture 'part1')"
 $code=$LASTEXITCODE
 Write-Output "BROWSER TERMINAL exit=$code"
}finally{
 Remember-OwnedProcesses
 foreach($ownedId in $ownedIds){if(Get-Process -Id $ownedId -ErrorAction SilentlyContinue){Stop-Process -Id $ownedId -ErrorAction SilentlyContinue}}
 $listeners=@(Get-NetTCPConnection -LocalPort 3114 -State Listen -ErrorAction SilentlyContinue)
 Write-Output "CLEANUP remainingPortListeners=$($listeners.Count)"
 Pop-Location
 foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$prior[$name],'Process')}
 Write-Output 'ENVIRONMENT RESTORED'
}
exit $code
