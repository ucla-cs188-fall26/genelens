param(
 [Parameter(Mandatory=$true)][string]$RuntimeCommit,
 [Parameter(Mandatory=$true)][string]$IndexAsset,
 [Parameter(Mandatory=$true)][string]$SceneAsset,
 [Parameter(Mandatory=$true)][string]$ImportWorkerAsset,
 [Parameter(Mandatory=$true)][string]$CaptureName,
 [Parameter(Mandatory=$true)][ValidateRange(1,100000)][int]$RootExpectedCases,
 [Parameter(Mandatory=$true)][ValidateRange(1,10000)][int]$RootExpectedFiles,
 [string]$ExpectedPlanSha256,
 [switch]$PrepareOnly,
 [switch]$Prepared
)
$ErrorActionPreference='Stop'
# Script-local only: CIM cmdlet progress tries to query a console buffer even
# under redirected pipes, which can throw after a successful browser process.
$ProgressPreference='SilentlyContinue'
# Reporting is advisory: a broken host/pipe must never interrupt ownership cleanup.
$script:launcherReportingErrors=[Collections.Generic.List[object]]::new()
$script:launcherReportingFailureCount=0
function Write-LauncherDiagnostic([string]$message,[switch]$Warning){
 try{
  if($Warning){[Console]::Error.WriteLine($message)}else{[Console]::Out.WriteLine($message)}
 }catch{
  $script:launcherReportingFailureCount++
  if($script:launcherReportingErrors.Count -lt 128){
   $script:launcherReportingErrors.Add(@{message=$message.Substring(0,[Math]::Min(4096,$message.Length));error=$_.Exception.Message.Substring(0,[Math]::Min(4096,$_.Exception.Message.Length))})
  }
 }
}
function Save-LauncherReportingErrors{
 if($script:launcherReportingFailureCount){
  $path=Join-Path $capture 'launcher-reporting-errors.json'
  Assert-SafeAncestors $path
  if(Test-Path -LiteralPath $path){throw 'Reporting failure evidence already exists; never overwrite.'}
  @{total=$script:launcherReportingFailureCount;retained=@($script:launcherReportingErrors.ToArray());limit=128;hostReportingOnly=$true;doesNotCertifyCleanup=$true}|ConvertTo-Json -Depth 5|Set-Content -LiteralPath $path -Encoding UTF8
 }
}
if($PrepareOnly.IsPresent -eq $Prepared.IsPresent){throw 'Choose exactly one: PrepareOnly or Prepared. Browser GO is never the default.'}
if($Prepared -and $ExpectedPlanSha256 -cnotmatch '^[a-f0-9]{64}$'){throw 'Prepared GO requires the root-reviewed exact plan SHA256.'}
if($RuntimeCommit -notmatch '^[a-f0-9]{40}$'){throw 'Root must supply the exact verified build source commit.'}
if($CaptureName -notmatch '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$' -or $CaptureName.Contains('..')){throw 'CaptureName must be a new single directory name.'}
foreach($asset in @($IndexAsset,$SceneAsset,$ImportWorkerAsset)){if($asset -notmatch '^[a-zA-Z0-9_-]+\.js$'){throw 'Exact compiled asset basenames are required.'}}
$repo='C:\Safe Room\Code\BioLens Example'
$capture=Join-Path 'D:\BioLens-Verification-Archive\captures' $CaptureName
$snapshot=Join-Path $capture 'snapshot'
function Assert-FullNativeHashResult($Lines,$ExitCode,[string]$Expected,[string]$Path){
 if($ExitCode -isnot [System.Int32]){throw "Invalid native Git exit status: $Path"}
 # Preserve the primary native failure before inspecting possibly absent output.
 if($ExitCode -ne 0){throw "Native Git hash failed (exit $ExitCode): $Path"}
 $rows=@($Lines)
 if($rows.Count -ne 1 -or $rows[0] -isnot [string]){throw "Invalid native Git hash output: $Path"}
 $actual=$rows[0].Trim()
 if($actual -cnotmatch '^[a-f0-9]{40}$'){throw "Invalid native Git hash output: $Path"}
 if($actual -cne $Expected){throw "Frozen committed closure differs: $Path"}
 return $actual
}
function Assert-FullSpecs($specs,[int]$expectedCases,[int]$expectedFiles){
 if($specs.Count -ne $expectedCases -or @($specs|Group-Object file).Count -ne $expectedFiles){throw 'Actual full discovery differs from root predeclared full census.'}
 $identities=@{}
 foreach($spec in $specs){
  if(!$spec.id -or $identities.ContainsKey([string]$spec.id)){throw 'Missing/duplicate full discovery identity.'}
  $identities[[string]$spec.id]=$true
  if($spec.file -cnotmatch '^[A-Za-z0-9_.-]+\.spec\.js$' -or $spec.file.Contains('..') -or !$spec.title -or $spec.line -lt 1 -or @($spec.tests).Count -ne 1){throw 'Unsafe filename or invalid single-project case metadata.'}
 }
}
function Build-WholeFilePartitions($specs){
 $files=[string[]]@($specs|Select-Object -ExpandProperty file -Unique)
 [Array]::Sort($files,[StringComparer]::Ordinal)
 $parts=[Collections.Generic.List[object]]::new();$currentFiles=[Collections.Generic.List[string]]::new();$currentCases=[Collections.Generic.List[object]]::new()
 foreach($file in $files){
  $cases=@($specs|Where-Object {$_.file -ceq $file})
  if($currentCases.Count -and $currentCases.Count+$cases.Count -gt 24){
   $parts.Add(@{number=$parts.Count+1;files=@($currentFiles.ToArray());cases=@($currentCases.ToArray());wholeFileException=$false})
   $currentFiles.Clear();$currentCases.Clear()
  }
  if($cases.Count -gt 24){$parts.Add(@{number=$parts.Count+1;files=@($file);cases=$cases;wholeFileException=$true})}
  else{$currentFiles.Add($file);foreach($case in $cases){$currentCases.Add($case)}}
 }
 if($currentCases.Count){$parts.Add(@{number=$parts.Count+1;files=@($currentFiles.ToArray());cases=@($currentCases.ToArray());wholeFileException=$false})}
 return $parts.ToArray()
}
function Assert-CaseIdentity($expected,$actual){
 if(@($expected).Count -ne @($actual).Count){throw 'Discovery case count changed.'}
 $expectedById=@{};$actualById=@{}
 foreach($case in $expected){if(!$case.id -or $expectedById.ContainsKey([string]$case.id)){throw 'Duplicate expected case ID.'};$expectedById[[string]$case.id]=$case}
 foreach($case in $actual){
  if(!$case.id -or $actualById.ContainsKey([string]$case.id) -or !$expectedById.ContainsKey([string]$case.id)){throw 'Missing/extra/duplicate actual case ID.'}
  $actualById[[string]$case.id]=$true;$priorCase=$expectedById[[string]$case.id]
  foreach($field in @('id','title','file','line')){if([string]$case.$field -cne [string]$priorCase.$field){throw "Discovery metadata changed: $field"}}
 }
}
$runtimeScope=@('src','shared','server','public','e2e','package.json','package-lock.json','vite.config.js','playwright.config.js')
function Assert-RootSource{
 & git -C $repo diff --quiet $RuntimeCommit -- @runtimeScope
 if($LASTEXITCODE){throw 'Root runtime/test source differs from the verified build source.'}
 $untracked=@(& git -C $repo ls-files --others --exclude-standard -- @runtimeScope)
 if($LASTEXITCODE -or $untracked.Count){throw 'Untracked runtime/test files are outside the verified source closure.'}
}
function Get-FullPortListeners{
 # Avoid the NetTCPIP CIM cmdlet's progress host under redirected consoles.
 # This OS-backed API reports both IPv4 and IPv6 listening endpoints.
 [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()|Where-Object {$_.Port -eq 3114}
}
function Assert-SafeAncestors([string]$path){
 $cursor=[IO.Path]::GetFullPath($path)
 while($cursor){
  if(Test-Path -LiteralPath $cursor){
   $item=Get-Item -LiteralPath $cursor -Force
   if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw "Reparse path is not allowed in this capture/dist tree: $cursor"}
  }
  $parent=[IO.Path]::GetDirectoryName($cursor)
  if(!$parent -or $parent -eq $cursor){break};$cursor=$parent
 }
}
function Safe-Files([string]$directory){
 Assert-SafeAncestors $directory
 $rootItem=Get-Item -LiteralPath $directory -Force
 if(!$rootItem.PSIsContainer){throw 'Inventory root is not a directory.'}
 $pending=[Collections.Generic.Stack[string]]::new();$pending.Push($rootItem.FullName);$visited=0
 while($pending.Count){
  $current=$pending.Pop();Assert-SafeAncestors $current
  foreach($item in (Get-ChildItem -LiteralPath $current -Force)){
   $visited++;if($visited -gt 100000 -or $item.FullName.Length -gt 2048){throw 'Safe traversal entry/path cap exceeded.'}
   if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw "Reparse inventory entry rejected before descent: $($item.FullName)"}
   if($item.PSIsContainer){$pending.Push($item.FullName)}else{$item}
  }
 }
}
Assert-RootSource
Assert-SafeAncestors $capture
Assert-SafeAncestors (Join-Path $repo 'dist')
if(Get-FullPortListeners){throw 'Isolated port occupied.'}
if($PrepareOnly){
 if(Test-Path -LiteralPath $capture){throw 'Capture exists; never overwrite.'}
 New-Item -ItemType Directory -Path $capture,$snapshot,(Join-Path $capture 'temp'),(Join-Path $capture 'data')|Out-Null
 & git -C $repo archive --format=tar "--output=$(Join-Path $capture 'runtime.tar')" $RuntimeCommit
 if($LASTEXITCODE){throw 'Git archive failed.'}
 & tar -xf (Join-Path $capture 'runtime.tar') -C $snapshot
 if($LASTEXITCODE){throw 'Git archive extraction failed.'}
 # Explicit safe traversal precedes every descent/copy. Never recursively follow
 # an unexpected junction; node_modules is the one separately created junction.
 $rootDistPath=(Get-Item -LiteralPath (Join-Path $repo 'dist')).FullName.TrimEnd('\')
 $copyFiles=@(Safe-Files $rootDistPath)
 $destinationDist=Join-Path $snapshot 'dist';Assert-SafeAncestors $destinationDist
 New-Item -ItemType Directory -Path $destinationDist|Out-Null
 foreach($item in $copyFiles){
  Assert-SafeAncestors $item.FullName
  $relative=$item.FullName.Substring($rootDistPath.Length+1)
  $destination=Join-Path $destinationDist $relative;Assert-SafeAncestors $destination
  $parent=[IO.Path]::GetDirectoryName($destination)
  if(!(Test-Path -LiteralPath $parent)){New-Item -ItemType Directory -Path $parent -Force|Out-Null}
  Assert-SafeAncestors $parent
  Copy-Item -LiteralPath $item.FullName -Destination $destination
 }
 New-Item -ItemType Junction -Path (Join-Path $snapshot 'node_modules') -Target (Join-Path $repo 'node_modules')|Out-Null
}elseif(!(Test-Path -LiteralPath (Join-Path $capture 'plan.json'))){throw 'Prepared plan does not exist.'}
if($Prepared){
 foreach($name in @('execution-started.json','partition-results.json','owned-process-observations.json','browser-cleanup-error.json')){
  if(Test-Path -LiteralPath (Join-Path $capture $name)){throw 'Original verification/execution evidence exists; no second GO/resume/rerun.'}
 }
}
Assert-SafeAncestors $snapshot
Assert-SafeAncestors (Join-Path $snapshot 'dist')
$dependency=Get-Item -LiteralPath (Join-Path $snapshot 'node_modules') -Force
Assert-SafeAncestors (Join-Path $repo 'node_modules')
if($dependency.LinkType -cne 'Junction' -or @($dependency.Target).Count -ne 1 -or [IO.Path]::GetFullPath([string]$dependency.Target[0]).TrimEnd('\') -ine [IO.Path]::GetFullPath((Join-Path $repo 'node_modules')).TrimEnd('\')){throw 'Only the exact intended node_modules junction is permitted.'}

function Dist-Inventory([string]$directory){
 Assert-SafeAncestors $directory
 $resolved=(Get-Item -LiteralPath $directory -Force).FullName.TrimEnd('\')
 $inventory=[ordered]@{}
 foreach($item in (Safe-Files $resolved|Sort-Object FullName)){
  $relative=$item.FullName.Substring($resolved.Length+1).Replace('\','/')
  $inventory[$relative]=@{bytes=$item.Length;sha256=(Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash}
 }
 return $inventory
}
function Assert-Inventory($actual,$expected){
 $actualKeys=@($actual.Keys);$expectedKeys=@($expected.PSObject.Properties.Name)
 if(@(Compare-Object $actualKeys $expectedKeys -CaseSensitive).Count){throw 'Compiled inventory paths changed.'}
 foreach($key in $actualKeys){if($actual[$key].bytes -ne $expected.$key.bytes -or $actual[$key].sha256 -ne $expected.$key.sha256){throw "Compiled inventory bytes changed: $key"}}
}
function Collect-Specs($suite,[int]$depth=0){if($depth -gt 64){throw 'Suite nesting cap exceeded.'};foreach($spec in $suite.specs){$spec};foreach($child in $suite.suites){Collect-Specs $child ($depth+1)}}

$names=@('TEMP','TMP','BIOLENS_DATA','BIOLENS_PYTHON','BIOLENS_ACK_MODE','BIOLENS_E2E_ACK_MODE','BIOLENS_BENCHMARK_STRAND','BIOLENS_E2E_PRODUCTION','BIOLENS_E2E_PORT','PLAYWRIGHT_JSON_OUTPUT_FILE','BIOLENS_NATIVE_GPU','BIOLENS_CPU_PROFILE','BIOLENS_TIMELINE_TRACE','BIOLENS_COMMIT_TRACE','BIOLENS_LONG_FRAME_TRACE','BIOLENS_COMPOSITOR_TRACE','BIOLENS_COMPOSITOR_EXPLICIT','BIOLENS_PHASE_TRACE','BIOLENS_PHASE_TIMELINE')
$names=@(($names+@([Environment]::GetEnvironmentVariables('Process').Keys|Where-Object {$_ -like 'BIOLENS_MIXED_*'}))|Select-Object -Unique)
$prior=@{};foreach($name in $names){$prior[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$ownedProcesses=@{}
$ownershipSamples=0
$scriptProcess=Get-CimInstance Win32_Process -Filter "ProcessId=$PID"
function Process-Record($process){
 return @{id=[int]$process.ProcessId;parent=[int]$process.ParentProcessId;created=$process.CreationDate.ToUniversalTime().ToString('o');command=$process.CommandLine;executable=$process.ExecutablePath}
}
function Same-Process($process,$record){
 if(!$process -or !$process.CreationDate){return $false};$current=Process-Record $process
 return $current.id -eq $record.id -and $current.parent -eq $record.parent -and $current.created -eq $record.created -and $current.command -ceq $record.command -and $current.executable -ceq $record.executable
}
function Remember-OwnedProcesses{
 $script:ownershipSamples++
 $processes=@(Get-CimInstance Win32_Process);$changed=$true
 while($changed){
  $changed=$false
  foreach($process in $processes){
   if($process.ProcessId -eq $PID -or !$process.CreationDate){continue}
   $record=Process-Record $process;$identity="$($record.id)|$($record.created)"
   if($ownedProcesses.ContainsKey($identity)){continue}
   $parent=@($processes|Where-Object ProcessId -eq $process.ParentProcessId)[0]
   if(!$parent){continue}
   $parentRecord=if($process.ParentProcessId -eq $PID){Process-Record $scriptProcess}else{@($ownedProcesses.Values|Where-Object {Same-Process $parent $_})[0]}
   if(!$parentRecord -or !(Same-Process $parent $parentRecord) -or $process.CreationDate -lt $parent.CreationDate){continue}
   $ownedProcesses[$identity]=$record;$changed=$true
  }
 }
}
function Clear-OwnedProcesses{
 Remember-OwnedProcesses
 $remaining=[Collections.Generic.List[object]]::new()
 $skippedIdentity=[Collections.Generic.List[object]]::new()
 foreach($record in @($ownedProcesses.Values|Sort-Object created -Descending)){
  $current=Get-CimInstance Win32_Process -Filter "ProcessId=$($record.id)" -ErrorAction SilentlyContinue
  if(Same-Process $current $record){
   Stop-Process -Id $record.id -ErrorAction SilentlyContinue
   $handle=Get-Process -Id $record.id -ErrorAction SilentlyContinue
   if($handle){try{[void]$handle.WaitForExit(1000)}finally{$handle.Dispose()}}
   $after=Get-CimInstance Win32_Process -Filter "ProcessId=$($record.id)" -ErrorAction SilentlyContinue
   if(Same-Process $after $record){$remaining.Add($record)}
  }
  elseif($current){$skippedIdentity.Add($record);Write-LauncherDiagnostic -Warning "Skipped process $($record.id): creation/parent/command identity no longer matches."}
 }
 return @{samples=$ownershipSamples;tracked=@($ownedProcesses.Values);skippedIdentity=@($skippedIdentity.ToArray());reportingFailureCount=$script:launcherReportingFailureCount;remainingOwned=@($remaining.ToArray());remainingPortListeners=@(Get-FullPortListeners).Count;limitation='Periodic ancestry sampling cannot prove absence of every short-lived orphan. Unproven/reused process identity is never grounds for killing.'}
}
function Write-NewJson([string]$path,$value){
 Assert-SafeAncestors $path
 if(Test-Path -LiteralPath $path){throw "Evidence already exists; never overwrite: $path"}
 $value|ConvertTo-Json -Depth 12|Set-Content -LiteralPath $path -Encoding UTF8
}
function Invoke-FullDiscovery([string[]]$CaseFiles,[string]$ManifestPath){
 # Capture native stderr independently: benign Node warnings must not become
 # terminating NativeCommandError records under PowerShell ErrorAction Stop.
 # Keep the warning bytes and still require the real process exit and manifest.
 $env:PLAYWRIGHT_JSON_OUTPUT_FILE=$ManifestPath
 $stdout=$ManifestPath+'.stdout.log';$stderr=$ManifestPath+'.stderr.log'
 foreach($path in @($stdout,$stderr)){Assert-SafeAncestors $path;if(Test-Path -LiteralPath $path){throw 'Discovery log already exists; never overwrite.'}}
 $arguments=@('node_modules/@playwright/test/cli.js','test')+@($CaseFiles)+@('--list','--reporter=json')
 $process=Start-Process -FilePath (Get-Command node.exe -ErrorAction Stop).Source -ArgumentList $arguments -WorkingDirectory $snapshot -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
 try{
  $processHandle=$process.Handle;Remember-OwnedProcesses
  while(!$process.WaitForExit(1000)){Remember-OwnedProcesses}
  $process.WaitForExit();Remember-OwnedProcesses
  if($null -eq $process.ExitCode -or $process.ExitCode -ne 0){throw 'Actual discovery process failed; inspect retained stderr/stdout.'}
  if(!(Test-Path -LiteralPath $ManifestPath)){throw 'Actual discovery manifest missing.'}
 }finally{$process.Dispose()}
}
$result=0
$browser=$null
$executionStarted=$false
$partitionResults=[Collections.Generic.List[object]]::new()
$partitionPins=[Collections.Generic.List[object]]::new()
Push-Location $snapshot
try{
 foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$null,'Process')}
 $env:TEMP=Join-Path $capture 'temp';$env:TMP=$env:TEMP;$env:BIOLENS_DATA=Join-Path $capture 'data';$env:BIOLENS_PYTHON=Join-Path $repo '.venv/Scripts/python.exe';$env:BIOLENS_E2E_PRODUCTION='1';$env:BIOLENS_E2E_PORT='3114'
 $rootDist=Dist-Inventory (Join-Path $repo 'dist');$frozenDist=Dist-Inventory (Join-Path $snapshot 'dist')
 $frozenDistObject=$frozenDist|ConvertTo-Json -Depth 5|ConvertFrom-Json
 Assert-Inventory $rootDist $frozenDistObject
 foreach($asset in @($IndexAsset,$SceneAsset,$ImportWorkerAsset)){if(!$frozenDist.Contains('assets/'+$asset)){throw "Expected entry asset missing: $asset"}}
 # Every committed path is checked, including indirect Python/model/data inputs.
 # Dirty user PNGs are not copied from the working tree or modified.
 $treeHelper=Join-Path $PSScriptRoot 'committed-tree-inventory.ps1';$archivedTreeHelper=Join-Path $snapshot 'problems/v4/committed-tree-inventory.ps1'
 Assert-SafeAncestors $treeHelper;Assert-SafeAncestors $archivedTreeHelper
 if((Get-FileHash -LiteralPath $treeHelper -Algorithm SHA256).Hash -cne (Get-FileHash -LiteralPath $archivedTreeHelper -Algorithm SHA256).Hash){throw 'Committed tree helper differs from archived candidate; no fallback.'}
 . $treeHelper
 $treeReceiptPath=Join-Path $capture $(if($PrepareOnly){'preparation-source-tree-process.json'}else{'prepared-source-tree-process.json'})
 Assert-SafeAncestors $treeReceiptPath;if(Test-Path -LiteralPath $treeReceiptPath){throw 'Tree process receipt already exists; never overwrite.'}
 $committedTree=Invoke-CommittedTreeInventory $repo $RuntimeCommit {Remember-OwnedProcesses} {param($receipt) Assert-SafeAncestors $treeReceiptPath;Write-CommittedTreeReceipt $treeReceiptPath $receipt}
 $sources=[Collections.Specialized.OrderedDictionary]::new([StringComparer]::Ordinal)
 foreach($file in $committedTree.Keys){
  Assert-SafeAncestors (Join-Path $snapshot $file)
  $expected=$committedTree[$file].blob
  $nativeOutput=@(& git -C $repo hash-object "--path=$file" (Join-Path $snapshot $file))
  $nativeExit=$LASTEXITCODE
  $actual=Assert-FullNativeHashResult -Lines $nativeOutput -ExitCode $nativeExit -Expected $expected -Path $file
  $item=Get-Item -LiteralPath (Join-Path $snapshot $file)
  $sources[$file]=@{bytes=$item.Length;gitBlob=$actual;sha256=(Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash}
 }
 if($PrepareOnly){
  # Metadata only: importing scientific packages here would not verify any of
  # these selected browser cases or resolve the retained full-suite classifier timeout.
  $probeInfo=[Diagnostics.ProcessStartInfo]::new()
  $probeInfo.FileName=$env:BIOLENS_PYTHON
  $probeInfo.Arguments='-I -S -B -c "import sys; print(sys.executable); print(sys.version)"'
  $probeInfo.UseShellExecute=$false;$probeInfo.CreateNoWindow=$true
  $probeInfo.RedirectStandardOutput=$true;$probeInfo.RedirectStandardError=$true
  $probe=[Diagnostics.Process]::Start($probeInfo)
  $probeProcess=Get-CimInstance Win32_Process -Filter "ProcessId=$($probe.Id)" -ErrorAction SilentlyContinue
  $probeRecord=if($probeProcess){Process-Record $probeProcess}else{$null}
  Remember-OwnedProcesses
  try{
   if(!$probe.WaitForExit(10000)){
    # Process object/start-time identity, not a broad PID kill. A mismatch is a
    # failed prerequisite requiring root intervention, never permission to kill.
    $current=Get-CimInstance Win32_Process -Filter "ProcessId=$($probe.Id)" -ErrorAction SilentlyContinue
    if($probeRecord -and (Same-Process $current $probeRecord)){$probe.Kill();[void]$probe.WaitForExit(1000)}
    throw 'Stdlib Python metadata probe exceeded 10 seconds; no browser launch. If identity could not be proven, root must inspect the retained child.'
   }
   $probeText=$probe.StandardOutput.ReadToEnd();$probeError=$probe.StandardError.ReadToEnd()
   if($probe.ExitCode -ne 0 -or $probeText.Length -gt 4096 -or $probeError.Length -gt 4096){throw 'Stdlib Python metadata probe failed.'}
   @{executable=$env:BIOLENS_PYTHON;output=$probeText;stderr=$probeError;timeoutMs=10000;scientificRuntimeCertified=$false}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $capture 'python-stdlib-metadata.json') -Encoding UTF8
   Write-LauncherDiagnostic 'Python stdlib metadata recorded; scientific runtime is NOT certified.'
  }finally{$probe.Dispose()}
 }
 $fullPath=Join-Path $capture 'full-discovery.json'
 if($PrepareOnly){
  if(Test-Path -LiteralPath $fullPath){throw 'Full discovery evidence exists.'}
  Invoke-FullDiscovery @() $fullPath
 }
 Assert-SafeAncestors $fullPath
 $full=@(Collect-Specs (Get-Content -LiteralPath $fullPath -Raw|ConvertFrom-Json))
 Assert-FullSpecs $full $RootExpectedCases $RootExpectedFiles
 $partitions=@(Build-WholeFilePartitions $full)
 $manifestHash=(Get-FileHash -LiteralPath $fullPath -Algorithm SHA256).Hash
 foreach($partition in $partitions){
  $manifestName='partition{0:D2}-discovery.json' -f [int]$partition.number;$manifestPath=Join-Path $capture $manifestName
  $caseFiles=@($partition.files|ForEach-Object {'e2e/'+$_})
  if($PrepareOnly){
   if(Test-Path -LiteralPath $manifestPath){throw 'Partition discovery evidence exists.'}
   Invoke-FullDiscovery $caseFiles $manifestPath
  }
  Assert-SafeAncestors $manifestPath
  $actual=@(Collect-Specs (Get-Content -LiteralPath $manifestPath -Raw|ConvertFrom-Json))
  Assert-CaseIdentity @($partition.cases) $actual
  $partitionPins.Add(@{number=$partition.number;files=@($partition.files);caseFiles=$caseFiles;cases=@($actual|Select-Object id,title,file,line);wholeFileException=$partition.wholeFileException;manifest=$manifestName;manifestBytes=(Get-Item -LiteralPath $manifestPath).Length;manifestSha256=(Get-FileHash -LiteralPath $manifestPath -Algorithm SHA256).Hash})
 }
 $allPartitionCases=@($partitionPins|ForEach-Object {$_.cases});Assert-CaseIdentity $full $allPartitionCases
 $settings=@{ack='original default';renderer='SwiftShader';diagnostics='all8OFF';retries=0;trace='on';port=3114;viewport=@(1440,1000);deadlines='original unchanged';partitionTarget=24;policy='ordinal sorted whole files; only indivisible file over24 may exceed target';freshData='new empty data/temp directory per partition'}
 $launcherSha=(Get-FileHash -LiteralPath $PSCommandPath -Algorithm SHA256).Hash
 if($PrepareOnly){
  $plan=@{profile='full-census-v1';runtimeCommit=$RuntimeCommit;launcherSha256=$launcherSha;rootExpectedCases=$RootExpectedCases;rootExpectedFiles=$RootExpectedFiles;entryAssets=@($IndexAsset,$SceneAsset,$ImportWorkerAsset);sources=$sources;dist=$frozenDist;fullCases=$full.Count;fullFiles=@($full|Group-Object file).Count;full=@($full|Select-Object id,title,file,line);fullManifest=@{name='full-discovery.json';bytes=(Get-Item -LiteralPath $fullPath).Length;sha256=$manifestHash};partitions=@($partitionPins.ToArray());settings=$settings}
  Write-NewJson (Join-Path $capture 'plan.json') $plan
  Write-LauncherDiagnostic "PREPARED ONLY full=$($full.Count)/$RootExpectedFiles partitions=$($partitionPins.Count) sourcePaths=$($sources.Count) compiledPaths=$($frozenDist.Count); no server/browser launched."
  return
 }
 $planPath=Join-Path $capture 'plan.json';Assert-SafeAncestors $planPath
 if((Get-FileHash -LiteralPath $planPath -Algorithm SHA256).Hash.ToLowerInvariant() -cne $ExpectedPlanSha256){throw 'Prepared plan differs from root-reviewed SHA256.'}
 $plan=Get-Content -LiteralPath $planPath -Raw|ConvertFrom-Json
 if($plan.profile -cne 'full-census-v1' -or $plan.runtimeCommit -cne $RuntimeCommit -or $plan.launcherSha256 -cne $launcherSha -or $plan.rootExpectedCases -ne $RootExpectedCases -or $plan.rootExpectedFiles -ne $RootExpectedFiles -or $plan.fullCases -ne $RootExpectedCases -or $plan.fullFiles -ne $RootExpectedFiles){throw 'Prepared full-census identity changed.'}
 if(@(Compare-Object @($plan.entryAssets) @($IndexAsset,$SceneAsset,$ImportWorkerAsset) -CaseSensitive).Count){throw 'Prepared entry assets changed.'}
 Assert-Inventory $frozenDist $plan.dist
 if(@(Compare-Object @($sources.Keys) @($plan.sources.PSObject.Properties.Name) -CaseSensitive).Count){throw 'Prepared source path set changed.'}
 foreach($file in $sources.Keys){if($plan.sources.$file.gitBlob -cne $sources[$file].gitBlob -or $plan.sources.$file.sha256 -cne $sources[$file].sha256 -or $plan.sources.$file.bytes -ne $sources[$file].bytes){throw "Prepared source pin changed: $file"}}
 if($plan.fullManifest.name -cne 'full-discovery.json' -or $plan.fullManifest.sha256 -cne $manifestHash -or $plan.fullManifest.bytes -ne (Get-Item -LiteralPath $fullPath).Length){throw 'Prepared full discovery pin changed.'}
 Assert-CaseIdentity @($plan.full) $full
 if(@($plan.partitions).Count -ne $partitionPins.Count){throw 'Prepared partition count changed.'}
 foreach($partition in $partitionPins){
  $priorPart=$plan.partitions[[int]$partition.number-1]
  if($priorPart.number -ne $partition.number -or $priorPart.manifest -cne $partition.manifest -or $priorPart.manifestSha256 -cne $partition.manifestSha256 -or $priorPart.manifestBytes -ne $partition.manifestBytes -or $priorPart.wholeFileException -ne $partition.wholeFileException){throw 'Prepared partition pin changed.'}
  if(@($priorPart.caseFiles).Count -ne @($partition.caseFiles).Count -or @(Compare-Object @($priorPart.caseFiles) @($partition.caseFiles) -CaseSensitive).Count -or @(Compare-Object @($priorPart.files) @($partition.files) -CaseSensitive).Count){throw 'Prepared whole-file partition changed.'}
  Assert-CaseIdentity @($priorPart.cases) @($partition.cases)
 }
 foreach($key in $settings.Keys){
  if($key -eq 'viewport'){if(@(Compare-Object @($plan.settings.$key) @($settings[$key])).Count){throw 'Prepared viewport changed.'}}
  elseif([string]$plan.settings.$key -cne [string]$settings[$key]){throw "Prepared settings changed: $key"}
 }
 Assert-RootSource
 if(Get-FullPortListeners){throw 'Isolated port occupied before full-census GO.'}
 foreach($partition in $partitionPins){if(Test-Path -LiteralPath (Join-Path $capture ('partition{0:D2}' -f [int]$partition.number))){throw 'Partition output exists; no resume/overwrite/rerun.'}}
 Write-NewJson (Join-Path $capture 'execution-started.json') @{runtimeCommit=$RuntimeCommit;planSha256=(Get-FileHash -LiteralPath $planPath -Algorithm SHA256).Hash;partitions=$partitionPins.Count;utc=[DateTime]::UtcNow.ToString('o');singleOriginalAttempt=$true}
 $executionStarted=$true
 Write-LauncherDiagnostic "LAUNCH original full=$RootExpectedCases/$RootExpectedFiles partitions=$($partitionPins.Count) runtime=$RuntimeCommit"
 foreach($partition in $partitionPins){
  $number=[int]$partition.number;$part=Join-Path $capture ('partition{0:D2}' -f $number)
  $ownedProcesses=@{};$ownershipSamples=0;$browser=$null;$partExit=1;$helperExit=$null;$launched=$false;$partError=$null;$cleanup=$null;$reportVerified=$false;$failedCases=@()
  try{
   Assert-SafeAncestors $part
   New-Item -ItemType Directory -Path $part,(Join-Path $part 'data'),(Join-Path $part 'temp')|Out-Null
   if(Get-FullPortListeners){throw 'Partition blocked: isolated port occupied; no unproven process will be killed.'}
   $env:TEMP=Join-Path $part 'temp';$env:TMP=$env:TEMP;$env:BIOLENS_DATA=Join-Path $part 'data'
   $env:PLAYWRIGHT_JSON_OUTPUT_FILE=Join-Path $part 'report.json'
   $stdoutPath=Join-Path $part 'browser-stdout.log';$stderrPath=Join-Path $part 'browser-stderr.log';$output=Join-Path $part 'attempt1'
   foreach($path in @($env:PLAYWRIGHT_JSON_OUTPUT_FILE,$stdoutPath,$stderrPath,$output)){if(Test-Path -LiteralPath $path){throw 'Original attempt evidence exists.'}}
   $command='npx playwright test '+($partition.caseFiles -join ' ')+' --retries=0 --trace=on --reporter=line,json --output='+$output
   $browser=Start-Process -FilePath $env:ComSpec -ArgumentList @('/d','/s','/c',('"'+$command+'"')) -WorkingDirectory $snapshot -WindowStyle Hidden -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath -PassThru
   $browserHandle=$browser.Handle;$launched=$true;Remember-OwnedProcesses;$lastHeartbeat=[DateTime]::UtcNow
   Write-LauncherDiagnostic "PARTITION $number LAUNCHED pid=$($browser.Id) cases=$(@($partition.cases).Count) files=$(@($partition.caseFiles).Count)"
   while(!$browser.WaitForExit(1000)){
    Remember-OwnedProcesses
    if(([DateTime]::UtcNow-$lastHeartbeat).TotalSeconds -ge 15){Write-LauncherDiagnostic "PARTITION $number LIVE pid=$($browser.Id) ownershipSamples=$ownershipSamples";$lastHeartbeat=[DateTime]::UtcNow}
   }
   $browser.WaitForExit();Remember-OwnedProcesses
   if($null -eq $browser.ExitCode){throw 'Original helper terminal exit unavailable.'}
   $helperExit=[int]$browser.ExitCode;$partExit=$helperExit
   if(!(Test-Path -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE)){throw 'Original partition report missing.'}
   Assert-SafeAncestors $env:PLAYWRIGHT_JSON_OUTPUT_FILE
   $report=Get-Content -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE -Raw|ConvertFrom-Json
   $reported=@(Collect-Specs $report);Assert-CaseIdentity @($partition.cases) $reported
   foreach($case in $reported){
    if(@($case.tests).Count -ne 1 -or $case.tests[0].expectedStatus -cne 'passed' -or @($case.tests[0].results).Count -ne 1 -or $case.tests[0].results[0].retry -ne 0){throw 'Original report omitted/skipped/retried a planned case.'}
   }
   $reportVerified=$true
   $failedCases=@($reported|Where-Object {$_.tests[0].status -cne 'expected' -or $_.tests[0].results[0].status -cne 'passed' -or @($_.tests[0].results[0].errors).Count -or $_.tests[0].results[0].error}|Select-Object id,title,file,line)
   if($failedCases.Count -or @($report.errors).Count){$partExit=1}
   Get-Content -LiteralPath $stdoutPath -Tail 12|ForEach-Object {Write-LauncherDiagnostic $_};Get-Content -LiteralPath $stderrPath -Tail 12|ForEach-Object {Write-LauncherDiagnostic $_}
  }catch{
   $partExit=1;$partError=@{message=$_.Exception.ToString();position=$_.InvocationInfo.PositionMessage;stack=$_.ScriptStackTrace}
   if(Test-Path -LiteralPath $part){try{Write-NewJson (Join-Path $part 'partition-error.json') $partError}catch{$partError=@{original=$partError;evidenceWriteError=$_.Exception.ToString()}}}
  }finally{
   try{
    $cleanup=Clear-OwnedProcesses
    if(@($cleanup.remainingOwned).Count -or $cleanup.remainingPortListeners){$partExit=1}
    $cleanup.phase='browser';$cleanup.launcherExitCode=$partExit;$cleanup.launched=$launched;$cleanup.partition=$number
    Write-NewJson (Join-Path $part 'owned-process-observations.json') $cleanup
   }catch{
    $partExit=1
    $cleanupFailure=$_.Exception.ToString()
    if(Test-Path -LiteralPath $part){try{Write-NewJson (Join-Path $part 'browser-cleanup-error.json') @{message=$cleanupFailure;noBroadKill=$true}}catch{$partError=@{original=$partError;cleanupError=$cleanupFailure;evidenceWriteError=$_.Exception.ToString()}}}
   }finally{if($browser){$browser.Dispose();$browser=$null}}
  }
  $partitionResults.Add(@{number=$number;launched=$launched;helperExitCode=$helperExit;launcherExitCode=$partExit;expectedCases=@($partition.cases).Count;reportIdentityVerified=$reportVerified;failedCases=$failedCases;error=$partError;cleanupRecorded=($null -ne $cleanup)})
  if($partExit -ne 0){$result=1}
  Write-LauncherDiagnostic "PARTITION $number TERMINAL exit=$partExit launched=$launched; continuing remaining original partitions without retry."
 }
 if($partitionResults.Count -ne $partitionPins.Count){$result=1}
 Write-NewJson (Join-Path $capture 'partition-results.json') @{profile='full-census-v1';runtimeCommit=$RuntimeCommit;launcherExitCode=$result;allPartitionsAttempted=($partitionResults.Count -eq $partitionPins.Count);partitions=@($partitionResults.ToArray());functionalAcceptance='Separate exact-case/report/trace audit required; helper exit0 is not scientific/native acceptance.'}
}catch{
 $result=1
 throw
}finally{
 try{
  $cleanup=Clear-OwnedProcesses
  if(@($cleanup.remainingOwned).Count -or $cleanup.remainingPortListeners){$result=1}
  $cleanup.phase=if($executionStarted){'browser'}else{'preparation-or-verification'};$cleanup.launcherExitCode=$result
  $cleanup.allPartitionsAttempted=($executionStarted -and $partitionResults.Count -eq $partitionPins.Count)
  $cleanupName=if($Prepared){'owned-process-observations.json'}else{'preparation-process-observations.json'}
  Write-NewJson (Join-Path $capture $cleanupName) $cleanup
  Write-LauncherDiagnostic "CLEANUP remainingPortListeners=$($cleanup.remainingPortListeners) remainingOwned=$(@($cleanup.remainingOwned).Count)"
 }catch{
  $result=1;$cleanupName=if($Prepared){'browser-cleanup-error.json'}else{'cleanup-error.json'}
  Write-NewJson (Join-Path $capture $cleanupName) @{message=$_.Exception.ToString();position=$_.InvocationInfo.PositionMessage;stack=$_.ScriptStackTrace;noBroadKill=$true}
  Write-LauncherDiagnostic -Warning 'Owned cleanup failed; retained original error evidence. No broad process kill.'
 }finally{
  if($browser){$browser.Dispose()};Pop-Location
  foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$prior[$name],'Process')}
  Write-LauncherDiagnostic 'ENVIRONMENT RESTORED'
  Save-LauncherReportingErrors
 }
 if($PrepareOnly -and $result -ne 0){throw 'Preparation cleanup failed; no browser GO.'}
}
exit $result
