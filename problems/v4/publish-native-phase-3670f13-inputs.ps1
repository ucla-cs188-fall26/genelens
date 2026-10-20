# Inert until explicitly invoked by root. Metadata publication only: no authority,
# preparation, discovery, build, Python, server or browser invocation.
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$repo='C:\Safe Room\Code\BioLens Example\problems\v4\generation-recovery-archive'
$commit='3670f13a539d89575483073679cc47dd3fffe5d8'
$archive='D:\BioLens-Verification-Archive'
$output=Join-Path $archive 'native-phase-3670f13-authority-inputs-v1'
$capture=Join-Path $archive 'captures/v4-phasetimeline-recovery-3670f13-v1'
$focusedPlan=Join-Path $archive 'captures/generation-recovery17-3670f13-v1/plan.json'
$discovery=Join-Path $archive 'captures/generation-recovery17-3670f13-v1/full-discovery.json'
$buildReceipt=Join-Path $archive 'node/generation-recovery-3670f13-clean-build-5c58092d7ab042b4890e23151d76d7b0/build.log'
function Safe([string]$path){
 $absolute=[IO.Path]::GetFullPath($path)
 if(![IO.Path]::IsPathRooted($path)){throw 'Absolute evidence path required.'}
 $cursor=$absolute
 while($cursor){
  if(Test-Path -LiteralPath $cursor){$item=Get-Item -LiteralPath $cursor -Force;if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse evidence/source path forbidden.'}}
  $parent=[IO.Path]::GetDirectoryName($cursor);if($parent -eq $cursor){break};$cursor=$parent
 }
}
function Read-Json([string]$path){Safe $path;$item=Get-Item -LiteralPath $path;if($item.PSIsContainer -or $item.Length -gt 8MB){throw 'Bounded existing JSON file required.'};return (Get-Content -LiteralPath $path -Raw|ConvertFrom-Json)}
function Digest([string]$path){Safe $path;return (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()}
function Git-Read([string[]]$arguments){
 $value=@(& git -C $repo @arguments);if($LASTEXITCODE){throw 'Read-only git identity check failed.'};return ($value -join "`n").Trim()
}
function Files([string]$directory){
 Safe $directory
 foreach($item in @(Get-ChildItem -LiteralPath $directory -Force)){
  Safe $item.FullName
  if($item.PSIsContainer){Files $item.FullName}else{$item}
 }
}
function Specs($suite){
 foreach($spec in $suite.specs){
  if(!$spec.id -or !$spec.file -or @($spec.tests).Count -ne 1 -or $spec.tests[0].expectedStatus -cne 'passed'){throw 'Exactly one enabled attempt per discovered spec required.'}
  $spec
 }
 foreach($child in $suite.suites){Specs $child}
}
function Publish-New([string]$path,$value){
 Safe $path
 $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($value|ConvertTo-Json -Depth 12 -Compress))
 if($bytes.Length -gt 8MB){throw 'Metadata exceeds supported bound.'}
 $stream=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
 try{$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()}
}
foreach($path in @($repo,$output,$capture,$focusedPlan,$discovery,$buildReceipt,$PSScriptRoot)){Safe $path}
if((Test-Path -LiteralPath $output) -or (Test-Path -LiteralPath $capture)){throw 'New exclusive metadata directory and unused capture required; no overwrite/retry.'}
if(!(Test-Path -LiteralPath $archive -PathType Container)){throw 'Existing evidence archive parent required.'}
if([IO.Path]::GetFullPath((Git-Read @('rev-parse','--show-toplevel'))) -ine [IO.Path]::GetFullPath($repo)){throw 'Selected repository must equal canonical git root.'}
if((Git-Read @('rev-parse',$commit)) -cne $commit){throw 'Exact immutable build source required.'}
if((Git-Read @('rev-parse','HEAD')) -cne $commit){throw 'This publisher requires the exact original3670 checkout HEAD, not a successor.'}
$closure=@('src','shared','server','public','e2e','package.json','package-lock.json','vite.config.js','playwright.config.js')
if((Git-Read (@('diff','--name-only',$commit,'--')+$closure)) -or (Git-Read (@('ls-files','--others','--exclude-standard','--')+$closure))){throw 'Runtime source is dirty or differs from the verified3670 build.'}
$fixture='e2e/v4-event-timing.spec.js'
$fixtureBlob='927fc6c35770ef7037d1de6481e45dc6709efaa8'
if((Git-Read @('rev-parse',($commit+':'+$fixture))) -cne $fixtureBlob){throw 'Reviewed original40 fixture identity required.'}
$reviewed=Read-Json $focusedPlan
if($reviewed.runtimeCommit -cne $commit -or $reviewed.selectionProfile -cne 'generation-recovery17-v1' -or $reviewed.fullCases -ne 691 -or $reviewed.fullFiles -ne 172 -or @($reviewed.selected).Count -ne 17){throw 'Original focused preparation identity/census mismatch.'}
if((Digest $discovery) -cne $reviewed.manifests.full.ToLowerInvariant()){throw 'Original discovery bytes differ from the retained focused plan.'}
$manifest=Read-Json $discovery
if(@($manifest.errors).Count){throw 'Original discovery contains errors.'}
$specs=@(Specs $manifest)
if($specs.Count -ne 691 -or @($specs|Group-Object file).Count -ne 172 -or @($specs|Group-Object id|Where-Object Count -ne 1).Count){throw 'Actual discovery must contain exactly691 enabled cases/172files without duplicate IDs.'}
if(@($specs|Where-Object {$_.file -ceq 'v4-event-timing.spec.js' -and $_.title -ceq 'AUT42 trusted discrete interactions: Event Timing rendering-update observations'}).Count -ne 1){throw 'Exact original native40 case missing.'}
$receiptItem=Get-Item -LiteralPath $buildReceipt
if($receiptItem.PSIsContainer -or $receiptItem.Length -gt 8MB -or (Get-Content -LiteralPath $buildReceipt -Raw) -notmatch 'built in [0-9.]+s'){throw 'Existing retained clean-build log required; never synthesize a build receipt.'}
$distPath=Join-Path $repo 'dist';$files=[ordered]@{}
$distFiles=@(Files $distPath|Sort-Object FullName)
foreach($item in $distFiles){
 $relative=$item.FullName.Substring($distPath.Length+1).Replace('\','/')
 $expected=$reviewed.dist.PSObject.Properties[$relative]
 $hash=Digest $item.FullName
 if(!$expected -or $expected.Value.bytes -ne $item.Length -or $expected.Value.sha256.ToLowerInvariant() -cne $hash){throw 'Current complete dist differs from retained original focused pins.'}
 $files[$relative]=[ordered]@{sha256=$hash;bytes=$item.Length}
}
if($files.Count -ne 17 -or @($reviewed.dist.PSObject.Properties).Count -ne 17){throw 'Exact complete17asset closure required.'}
$wasm=[ordered]@{path='assets/editor-draft-hash-wasm-C3Z5Vkzd.js';sha256='1f8353b82ae714457667619e2dea60a7a4d5c447097a7ee1cc92b30903b872dd';bytes=18196}
if(!$files.Contains($wasm.path) -or $files[$wasm.path].bytes -ne $wasm.bytes -or $files[$wasm.path].sha256 -cne $wasm.sha256){throw 'Exact declared embedded WASM asset required.'}
$launcherPins=[ordered]@{}
foreach($name in @('run-native-phase-frozen.py','native-phase-plan.py','native-phase-windows-job.py')){$launcherPins[$name]=Digest (Join-Path $PSScriptRoot $name)}
$inventory=[ordered]@{schema='biolens-full-dist-inventory/1';buildSourceCommit=$commit;buildReceiptSha256=(Digest $buildReceipt);files=$files;embeddedWasmAsset=$wasm}
# Exclusive directory creation and CreateNew files retain partial publication on
# failure. Never clean up or relabel an existing evidence directory.
New-Item -ItemType Directory -Path $output -ErrorAction Stop|Out-Null
$inventoryPath=Join-Path $output 'inventory.json';$planPath=Join-Path $output 'plan.json'
Publish-New $inventoryPath $inventory
$plan=[ordered]@{schema='biolens-native-phase-root-plan/1';approvedFor='one-native40-phase-timeline-diagnostic-not-acceptance';commit=$commit;baseline=$commit;captureName='v4-phasetimeline-recovery-3670f13-v1';buildInventorySha256=(Digest $inventoryPath);buildReceiptSha256=$inventory.buildReceiptSha256;fullDiscoverySha256=(Digest $discovery);fullCaseCount=691;fullFileCount=172;launcherSourceSha256=$launcherPins;nativeFixtureBlob=$fixtureBlob}
Publish-New $planPath $plan
foreach($path in @($inventoryPath,$planPath,$buildReceipt,$discovery)){[Console]::Out.WriteLine($path+' SHA256='+(Digest $path))}
