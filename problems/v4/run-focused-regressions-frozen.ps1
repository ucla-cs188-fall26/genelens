param(
 [Parameter(Mandatory=$true)][string]$RuntimeCommit,
 [Parameter(Mandatory=$true)][string]$IndexAsset,
 [Parameter(Mandatory=$true)][string]$SceneAsset,
 [Parameter(Mandatory=$true)][string]$ImportWorkerAsset,
 [Parameter(Mandatory=$true)][string]$CaptureName,
 [ValidateSet('original16-v1','endpoint28-v1','ui34-v1','ownership26-v1','interaction30-v1','repairs60-v1','repairs66-v1','editor4-v1','editor-manager6-v1','regression18-v1','completion15-v1','completion-performance1-v1','generation-recovery17-v1','computation-intent21-v1','exact-gesture23-v1','visible-contact34-v1','visible-contact64-v1','visible-contact66-v1','visible-contact69-v1','compact-recovery71-v1','af-intent73-v1','viewport-note82-v1','stationary-tooltip2-v1','dense-annotations2-v1','exon-overflow2-v1','annotation-exon4-v1','readable-annotation-exon8-v1','transcript-context2-v1','structure-residue2-v1','feature-inventory6-v1','transcript-context2-v2','variant-changes2-v1','transcript-context2-v3','transcript-variant-recovery10-v1','variant-working-pending6-v1','working-af3-recovery4-v1','af3-atlas-recovery4-v1','af3-atlas-detail6-v1','workflow-core102-v1')][string]$SelectionProfile='original16-v1',
 [string]$ExpectedPlanSha256,
 [switch]$PrepareOnly,
 [switch]$Prepared,
 [string]$RepositoryPath='C:\Safe Room\Code\BioLens Example',
 [string]$PythonExecutable='C:\Safe Room\Code\BioLens Example\.venv\Scripts\python.exe'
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
function Assert-FocusedSocketDiagnosticOff($value){if($null -ne $value){throw 'Server socket diagnostic must be unset for existing focused profiles.'}}
Assert-FocusedSocketDiagnosticOff ([Environment]::GetEnvironmentVariable('BIOLENS_SERVER_SOCKET_DIAGNOSTIC','Process'))
if($Prepared -and $SelectionProfile -cin @('repairs60-v1','repairs66-v1','editor4-v1','editor-manager6-v1','regression18-v1','completion15-v1','completion-performance1-v1','generation-recovery17-v1','computation-intent21-v1','exact-gesture23-v1','visible-contact34-v1','visible-contact64-v1','visible-contact66-v1','visible-contact69-v1','compact-recovery71-v1','af-intent73-v1','viewport-note82-v1','stationary-tooltip2-v1','dense-annotations2-v1','exon-overflow2-v1','annotation-exon4-v1','readable-annotation-exon8-v1','transcript-context2-v1','structure-residue2-v1','feature-inventory6-v1','transcript-context2-v2','variant-changes2-v1','transcript-context2-v3','transcript-variant-recovery10-v1','variant-working-pending6-v1','working-af3-recovery4-v1','af3-atlas-recovery4-v1','af3-atlas-detail6-v1','workflow-core102-v1') -and $ExpectedPlanSha256 -notmatch '^[a-fA-F0-9]{64}$'){throw 'Prepared repairs/editor/regression/completion profiles require the reviewed exact plan SHA256.'}
if($RuntimeCommit -notmatch '^[a-f0-9]{40}$'){throw 'Root must supply the exact verified build source commit.'}
if($CaptureName -notmatch '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$' -or $CaptureName.Contains('..')){throw 'CaptureName must be a new single directory name.'}
foreach($asset in @($IndexAsset,$SceneAsset,$ImportWorkerAsset)){if($asset -notmatch '^[a-zA-Z0-9_-]+\.js$'){throw 'Exact compiled asset basenames are required.'}}
function Assert-FocusedRepositoryRoot([string]$requested,[string]$gitRoot){
 if([string]::IsNullOrWhiteSpace($requested) -or [string]::IsNullOrWhiteSpace($gitRoot)){throw 'Repository root identity is missing.'}
 $requestedFull=[IO.Path]::GetFullPath($requested).TrimEnd('\','/')
 $gitFull=[IO.Path]::GetFullPath($gitRoot).TrimEnd('\','/')
 if(![string]::Equals($requestedFull,$gitFull,[StringComparison]::OrdinalIgnoreCase)){throw 'RepositoryPath must equal its canonical git --show-toplevel root, not a nested directory.'}
}
$repositoryItem=Get-Item -LiteralPath $RepositoryPath -ErrorAction Stop
if(!$repositoryItem.PSIsContainer){throw 'RepositoryPath must be an existing checkout directory.'}
$repo=$repositoryItem.FullName
$gitRoots=@(& git -C $repo rev-parse --show-toplevel)
if($LASTEXITCODE -ne 0 -or $gitRoots.Count -ne 1){throw 'Cannot establish the requested checkout git root.'}
Assert-FocusedRepositoryRoot $repo $gitRoots[0]
# Resolve prerequisites before creating or pinning any capture artifacts. The
# isolated checkout need not own a duplicate scientific Python environment.
$pythonItem=Get-Item -LiteralPath $PythonExecutable -ErrorAction Stop
if($pythonItem.PSIsContainer -or $pythonItem.Extension -ine '.exe'){throw 'PythonExecutable must resolve to an existing executable file.'}
$validatedPython=$pythonItem.FullName
$capture=Join-Path 'D:\BioLens-Verification-Archive\captures' $CaptureName
$snapshot=Join-Path $capture 'snapshot'
function Get-FocusedSelectionProfile([string]$name){
 $counts=[ordered]@{
 'v4-automatic-save-retry.spec.js'=4
 'v4-run-snapshot-inspection.spec.js'=4
 'v4-adaptive-tutorial.spec.js'=2
 'v4-exact-scene-targets.spec.js'=4
 'v4-annotation-rename-conflict.spec.js'=2
 }
 switch -CaseSensitive ($name){
  'workflow-core102-v1' {
   return @{name=$name;fullCases=725;fullFiles=187;selectedCases=102;caseCounts=[ordered]@{'v4-browsing-working-ownership.spec.js'=2;'v4-import-staging.spec.js'=4;'v4-native-selection-sync.spec.js'=6;'v4-annotation-endpoint-drafts.spec.js'=2;'v4-draft-difference.spec.js'=2;'v4-automatic.spec.js'=10;'v4-gc-summary.spec.js'=2;'v4-transcripts-scales.spec.js'=8;'v4-variants.spec.js'=2;'v4-pending-guide-freshness.spec.js'=2;'v4-primer-pair-selection.spec.js'=4;'v4-context-input-ownership.spec.js'=2;'v4-proposals.spec.js'=4;'v4-compound-recovery.spec.js'=4;'v4-sync-pause.spec.js'=2;'v4-tool-parity.spec.js'=46}}
  }
  'af3-atlas-detail6-v1' {
   return @{name=$name;fullCases=725;fullFiles=187;selectedCases=6;caseCounts=[ordered]@{'v4-af3-declaration-recovery.spec.js'=2;'v4-atlas-gene-recovery.spec.js'=2;'v4-chromosome-gene-recovery.spec.js'=2}}
  }
  'af3-atlas-recovery4-v1' {
   return @{name=$name;fullCases=723;fullFiles=186;selectedCases=4;caseCounts=[ordered]@{'v4-af3-declaration-recovery.spec.js'=2;'v4-atlas-gene-recovery.spec.js'=2}}
  }
  'working-af3-recovery4-v1' {
   return @{name=$name;fullCases=721;fullFiles=185;selectedCases=4;caseCounts=[ordered]@{'v4-working-transcript-disclosure.spec.js'=2;'v4-af3-declaration-recovery.spec.js'=2}}
  }
  'variant-working-pending6-v1' {
   return @{name=$name;fullCases=719;fullFiles=184;selectedCases=6;caseCounts=[ordered]@{'v4-variant-change-disclosure.spec.js'=2;'v4-working-transcript-disclosure.spec.js'=2;'v4-graphics-pending-retry.spec.js'=2}}
  }
  'transcript-variant-recovery10-v1' {
   return @{name=$name;fullCases=715;fullFiles=182;selectedCases=10;caseCounts=[ordered]@{'v4-exon-overflow.spec.js'=2;'v4-variant-change-disclosure.spec.js'=2;'v4-graphics-draft-recovery.spec.js'=2;'v4-graphics-recovery-reachability.spec.js'=4}}
  }
  'variant-changes2-v1' {
   return @{name=$name;fullCases=715;fullFiles=182;selectedCases=2;caseCounts=[ordered]@{'v4-variant-change-disclosure.spec.js'=2}}
  }
  'transcript-context2-v3' {
   return @{name=$name;fullCases=715;fullFiles=182;selectedCases=2;caseCounts=[ordered]@{'v4-exon-overflow.spec.js'=2}}
  }
  'transcript-context2-v2' {
   return @{name=$name;fullCases=713;fullFiles=181;selectedCases=2;caseCounts=[ordered]@{'v4-exon-overflow.spec.js'=2}}
  }
  'feature-inventory6-v1' {
   return @{name=$name;fullCases=713;fullFiles=181;selectedCases=6;caseCounts=[ordered]@{'v4-native-selection-sync.spec.js'=6}}
  }
  'structure-residue2-v1' {
   return @{name=$name;fullCases=711;fullFiles=181;selectedCases=2;caseCounts=[ordered]@{'v4-structure-residue-inventory.spec.js'=2}}
  }
  'transcript-context2-v1' {
   return @{name=$name;fullCases=709;fullFiles=180;selectedCases=2;caseCounts=[ordered]@{'v4-exon-overflow.spec.js'=2}}
  }
  'readable-annotation-exon8-v1' {
   return @{name=$name;fullCases=709;fullFiles=180;selectedCases=8;caseCounts=[ordered]@{'v4-dense-scene-annotations.spec.js'=2;'v4-exon-overflow.spec.js'=2;'v4-annotation-caption-density.spec.js'=2;'v4-exon-overflow-scroll.spec.js'=2}}
  }
  'annotation-exon4-v1' {
   return @{name=$name;fullCases=705;fullFiles=178;selectedCases=4;caseCounts=[ordered]@{'v4-dense-scene-annotations.spec.js'=2;'v4-exon-overflow.spec.js'=2}}
  }
  'exon-overflow2-v1' {
   return @{name=$name;fullCases=705;fullFiles=178;selectedCases=2;caseCounts=[ordered]@{'v4-exon-overflow.spec.js'=2}}
  }
  'dense-annotations2-v1' {
   return @{name=$name;fullCases=703;fullFiles=177;selectedCases=2;caseCounts=[ordered]@{'v4-dense-scene-annotations.spec.js'=2}}
  }
  'stationary-tooltip2-v1' {
   return @{name=$name;fullCases=701;fullFiles=176;selectedCases=2;caseCounts=[ordered]@{'v4-stationary-tooltip-layout.spec.js'=2}}
  }
  'viewport-note82-v1' {
   $successor=Get-FocusedSelectionProfile 'af-intent73-v1'
   $successor.name=$name;$successor.fullCases=699;$successor.fullFiles=175;$successor.selectedCases=82
   $successor.caseCounts['v4-viewport-note-edge-preparation.spec.js']=4
   $successor.caseCounts['freeform-annotations.spec.js']=1
   $successor.caseCounts['v4-gesture-cancellation.spec.js']=4
   return $successor
  }
  'af-intent73-v1' {
   $successor=Get-FocusedSelectionProfile 'compact-recovery71-v1'
   $successor.name=$name;$successor.fullCases=699;$successor.fullFiles=175;$successor.selectedCases=73
   $successor.caseCounts['v4-alphafold-manual-intent.spec.js']=2
   return $successor
  }
  'compact-recovery71-v1' {
   $successor=Get-FocusedSelectionProfile 'visible-contact69-v1'
   $successor.name=$name;$successor.fullCases=697;$successor.fullFiles=174;$successor.selectedCases=71
   $successor.caseCounts['v4-compact-source-recovery.spec.js']=2
   return $successor
  }
  'visible-contact69-v1' {
   $successor=Get-FocusedSelectionProfile 'visible-contact66-v1'
   $successor.name=$name;$successor.selectedCases=69
   $successor.caseCounts['v4-touch-pinch-continuity.spec.js']=3
   return $successor
  }
  'visible-contact66-v1' {
   $successor=Get-FocusedSelectionProfile 'visible-contact64-v1'
   $successor.name=$name;$successor.selectedCases=66
   $successor.caseCounts['v4-optimization-invocation-race.spec.js']=2
   return $successor
  }
  'visible-contact64-v1' {
   $successor=Get-FocusedSelectionProfile 'visible-contact34-v1'
   $successor.name=$name;$successor.selectedCases=64
   $successor.caseCounts['v4-gesture-matrix.spec.js']=30
   return $successor
  }
  'visible-contact34-v1' {
   $successor=Get-FocusedSelectionProfile 'exact-gesture23-v1'
   $successor.name=$name;$successor.selectedCases=34
   $successor.caseCounts['helix-highlights.spec.js']=3
   $successor.caseCounts['spec2-immersive.spec.js']=8
   return $successor
  }
  'exact-gesture23-v1' {
   $successor=Get-FocusedSelectionProfile 'computation-intent21-v1'
   $successor.name=$name;$successor.selectedCases=23
   $successor.caseCounts['v4-cross-geometry-selection.spec.js']=2
   return $successor
  }
  'computation-intent21-v1' {
   $successor=Get-FocusedSelectionProfile 'generation-recovery17-v1'
   $successor.name=$name;$successor.fullCases=695;$successor.fullFiles=173;$successor.selectedCases=21
   $successor.caseCounts['v4-computation-completion-intent.spec.js']=4
   return $successor
  }
  'generation-recovery17-v1' {
   $successor=Get-FocusedSelectionProfile 'completion15-v1'
   $successor.name=$name;$successor.fullCases=691;$successor.fullFiles=172;$successor.selectedCases=17
   $successor.caseCounts['v4-generation-recovery-archive.spec.js']=2
   return $successor
  }
  'completion15-v1' {
   return @{name=$name;fullCases=689;fullFiles=171;selectedCases=15;caseCounts=[ordered]@{'v4-annotation-tombstone-restore.spec.js'=2;'v4-generation-lost-ack.spec.js'=2;'v4-orf-candidate-disclosure.spec.js'=2;'v4-mixed-resource-recovery.spec.js'=1;'v4-resolved-annotation-undo.spec.js'=2;'v4-project-annotation-manager-browse.spec.js'=2;'v4-training-history.spec.js'=2;'v4-evidence-retrieval-controls.spec.js'=2}}
  }
  'completion-performance1-v1' {
   return @{name=$name;fullCases=689;fullFiles=171;selectedCases=1;caseCounts=[ordered]@{'v4-browser-benchmark.spec.js'=1}}
  }
  'regression18-v1' {
   return @{name=$name;fullCases=672;fullFiles=165;selectedCases=18;caseCounts=[ordered]@{'v4-construct-browse-return.spec.js'=2;'v4-continuity.spec.js'=6;'v4-cross-level-highlight.spec.js'=4;'v4-indel-domain-pan.spec.js'=2;'v4-lowercase-result-handoff.spec.js'=2;'v4-reference-ownership.spec.js'=2}}
  }
  'editor-manager6-v1' {
   return @{name=$name;fullCases=672;fullFiles=165;selectedCases=6;caseCounts=[ordered]@{'v4-broad-lod-working-editor.spec.js'=4;'v4-project-annotation-manager-browse.spec.js'=2}}
  }
  'editor4-v1' {
   return @{name=$name;fullCases=670;fullFiles=164;selectedCases=4;caseCounts=[ordered]@{'v4-broad-lod-working-editor.spec.js'=4}}
  }
  'repairs66-v1' {
   $successor=Get-FocusedSelectionProfile 'repairs60-v1'
   $successor.caseCounts['chromosome-popup.spec.js']=15
   $successor.caseCounts['v4-saved-annotation-card-presentation.spec.js']=2
   return @{name=$name;fullCases=666;fullFiles=163;selectedCases=66;caseCounts=$successor.caseCounts}
  }
  'repairs60-v1' {
   $repairCounts=[ordered]@{
    'chromosome-popup.spec.js'=11
    'genomic-context.spec.js'=1
    'scene-selection.spec.js'=1
    'scene-workspace.spec.js'=1
    'v4-chromosome-metadata-ownership.spec.js'=2
    'v4-chromosome-metadata-toolbar.spec.js'=6
    'v4-editor-prefix-recovery.spec.js'=2
    'v4-evidence-lane-pages.spec.js'=2
    'v4-evidence-legend-details.spec.js'=4
    'v4-exact-tools-dock-coexistence.spec.js'=8
    'v4-inline-preparation-original-operation.spec.js'=2
    'v4-motif-annotation-batch.spec.js'=4
    'v4-numeric-preparation-recovery.spec.js'=10
    'v4-viewport-note-edge-preparation.spec.js'=4
    'workspace.spec.js'=2
   }
   return @{name=$name;fullCases=660;fullFiles=162;selectedCases=60;caseCounts=$repairCounts}
  }
  'interaction30-v1' {
   $interaction=Get-FocusedSelectionProfile 'ownership26-v1'
   $interaction.caseCounts['v4-cross-level-highlight.spec.js']=4
   return @{name=$name;fullCases=590;fullFiles=146;selectedCases=30;caseCounts=$interaction.caseCounts}
  }
  'ownership26-v1' {
   $ownershipCounts=[ordered]@{
    'v4-auth-session-ownership.spec.js'=4
    'v4-custom-broad-highlights.spec.js'=4
    'v4-custom-observed-gene-regions.spec.js'=2
    'v4-manual-annotation-draft-ownership.spec.js'=2
    'v4-transition-intents.spec.js'=6
    'workspace.spec.js'=2
    'v4-producer-lineage.spec.js'=2
    'v4-pin-placement-ownership.spec.js'=4
   }
   return @{name=$name;fullCases=586;fullFiles=145;selectedCases=26;caseCounts=$ownershipCounts}
  }
  'original16-v1' {return @{name=$name;fullCases=538;fullFiles=128;selectedCases=16;caseCounts=$counts}}
  'endpoint28-v1' {
   $counts['v4-annotation-endpoint-drafts.spec.js']=2
   $counts['v4-annotation-endpoint-surfaces.spec.js']=4
   $counts['v4-annotation-interval-edit.spec.js']=6
   return @{name=$name;fullCases=544;fullFiles=130;selectedCases=28;caseCounts=$counts}
  }
  'ui34-v1' {
   $counts['v4-annotation-endpoint-drafts.spec.js']=2
   $counts['v4-annotation-endpoint-surfaces.spec.js']=4
   $counts['v4-annotation-interval-edit.spec.js']=6
   $counts['v4-annotation-inspection.spec.js']=2
   $counts['v4-annotation-filter-focus.spec.js']=2
   $counts['v4-modal-focus.spec.js']=2
   return @{name=$name;fullCases=550;fullFiles=133;selectedCases=34;caseCounts=$counts}
  }
  default {throw 'Unknown exact focused selection profile.'}
 }
}
function Assert-FocusedPlanHash([string]$profileName,[string]$expected,[string]$actual){
 if($profileName -cin @('repairs60-v1','repairs66-v1','editor4-v1','editor-manager6-v1','regression18-v1','completion15-v1','completion-performance1-v1','generation-recovery17-v1','computation-intent21-v1','exact-gesture23-v1','visible-contact34-v1','visible-contact64-v1','visible-contact66-v1','visible-contact69-v1','compact-recovery71-v1','af-intent73-v1','viewport-note82-v1','stationary-tooltip2-v1','dense-annotations2-v1','exon-overflow2-v1','annotation-exon4-v1','readable-annotation-exon8-v1','transcript-context2-v1','structure-residue2-v1','feature-inventory6-v1','transcript-context2-v2','variant-changes2-v1','transcript-context2-v3','transcript-variant-recovery10-v1','variant-working-pending6-v1','working-af3-recovery4-v1','af3-atlas-recovery4-v1','af3-atlas-detail6-v1','workflow-core102-v1') -or $expected){
  if($expected -notmatch '^[a-fA-F0-9]{64}$' -or $actual -notmatch '^[a-fA-F0-9]{64}$' -or $expected.ToLowerInvariant() -cne $actual.ToLowerInvariant()){throw 'Prepared reviewed plan SHA256 mismatch or missing pin.'}
 }
}
function Assert-FocusedPreparedProfile($plan,$profile){
 if($null -ne $plan.PSObject.Properties['serverSocketDiagnostic'] -and $plan.serverSocketDiagnostic -cne 'OFF'){throw 'Server socket diagnostic prepared scope changed.'}
 $hasProfile=$null -ne $plan.PSObject.Properties['selectionProfile']
 $hasExpected=$null -ne $plan.PSObject.Properties['expectedDiscovery']
 if($hasProfile -ne $hasExpected){throw 'Prepared profile fields are incomplete.'}
 if($hasProfile){
  if($plan.selectionProfile -cne $profile.name){throw 'Prepared selection profile changed.'}
  $expected=$plan.expectedDiscovery
  if(!$expected -or $expected.fullCases -ne $profile.fullCases -or $expected.fullFiles -ne $profile.fullFiles -or $expected.selectedCases -ne $profile.selectedCases){throw 'Prepared expected discovery changed.'}
  if(!$expected.caseCounts -or @(Compare-Object @($profile.caseCounts.Keys) @($expected.caseCounts.PSObject.Properties.Name) -CaseSensitive).Count){throw 'Prepared expected file set changed.'}
  foreach($file in $profile.caseCounts.Keys){if($expected.caseCounts.$file -ne $profile.caseCounts[$file]){throw "Prepared expected file count changed: $file"}}
 }elseif($profile.name -cne 'original16-v1'){throw 'Only the original profile can consume an unprofiled legacy plan.'}
 if($plan.fullCases -ne $profile.fullCases -or $plan.fullFiles -ne $profile.fullFiles -or @($plan.selected).Count -ne $profile.selectedCases){throw 'Prepared actual discovery scope changed.'}
 $expectedFiles=@($profile.caseCounts.Keys|ForEach-Object {'e2e/'+$_})
 if(@($plan.caseFiles).Count -ne $expectedFiles.Count -or @(Compare-Object $expectedFiles @($plan.caseFiles) -CaseSensitive).Count){throw 'Prepared case file selection changed.'}
}
$profile=Get-FocusedSelectionProfile $SelectionProfile
$caseCounts=$profile.caseCounts
$caseFiles=@($caseCounts.Keys|ForEach-Object {'e2e/'+$_})
$runtimeScope=@('src','shared','server','public','e2e','package.json','package-lock.json','vite.config.js','playwright.config.js')
function Assert-RootSource{
 & git -C $repo diff --quiet $RuntimeCommit -- @runtimeScope
 if($LASTEXITCODE){throw 'Root runtime/test source differs from the verified build source.'}
 $untracked=@(& git -C $repo ls-files --others --exclude-standard -- @runtimeScope)
 if($LASTEXITCODE -or $untracked.Count){throw 'Untracked runtime/test files are outside the verified source closure.'}
}
function Get-FocusedPortListeners{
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
 $pending=[Collections.Generic.Stack[string]]::new();$pending.Push($rootItem.FullName)
 while($pending.Count){
  $current=$pending.Pop();Assert-SafeAncestors $current
  foreach($item in (Get-ChildItem -LiteralPath $current -Force)){
   if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw "Reparse inventory entry rejected before descent: $($item.FullName)"}
   if($item.PSIsContainer){$pending.Push($item.FullName)}else{$item}
  }
 }
}
Assert-RootSource
Assert-SafeAncestors $capture
Assert-SafeAncestors (Join-Path $repo 'dist')
if(Get-FocusedPortListeners){throw 'Isolated port occupied.'}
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
if($Prepared){Assert-FocusedPlanHash $SelectionProfile $ExpectedPlanSha256 (Get-FileHash -LiteralPath (Join-Path $capture 'plan.json') -Algorithm SHA256).Hash}
Assert-SafeAncestors $snapshot
Assert-SafeAncestors (Join-Path $snapshot 'dist')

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
 if(@(Compare-Object $actualKeys $expectedKeys).Count){throw 'Compiled inventory paths changed.'}
 foreach($key in $actualKeys){if($actual[$key].bytes -ne $expected.$key.bytes -or $actual[$key].sha256 -ne $expected.$key.sha256){throw "Compiled inventory bytes changed: $key"}}
}
function Collect-Specs($suite){foreach($spec in $suite.specs){$spec};foreach($child in $suite.suites){Collect-Specs $child}}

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
   if($process.ProcessId -eq $PID -or $ownedProcesses.ContainsKey([int]$process.ProcessId)){continue}
   $parentRecord=if($process.ParentProcessId -eq $PID){Process-Record $scriptProcess}else{$ownedProcesses[[int]$process.ParentProcessId]}
   if(!$parentRecord){continue}
   $parent=@($processes|Where-Object ProcessId -eq $process.ParentProcessId)[0]
   if(!(Same-Process $parent $parentRecord) -or $process.CreationDate -lt $parent.CreationDate){continue}
   $ownedProcesses[[int]$process.ProcessId]=Process-Record $process;$changed=$true
  }
 }
}
function Invoke-FocusedDiscovery([string[]]$CaseFiles,[string]$ManifestPath){
 # Retain native stderr without promoting benign Node warnings to terminating
 # PowerShell NativeCommandError records. Require the actual exit and manifest.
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
$executionFailed=$false
$browser=$null
Push-Location $snapshot
try{
 foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$null,'Process')}
 $env:TEMP=Join-Path $capture 'temp';$env:TMP=$env:TEMP;$env:BIOLENS_DATA=Join-Path $capture 'data';$env:BIOLENS_PYTHON=$validatedPython;$env:BIOLENS_E2E_PRODUCTION='1';$env:BIOLENS_E2E_PORT='3114'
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
  $actual=(& git -C $repo hash-object "--path=$file" (Join-Path $snapshot $file)).Trim()
  if($LASTEXITCODE -or $actual -ne $expected){throw "Frozen committed closure differs: $file"}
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
 $fullPath=Join-Path $capture 'full-discovery.json';$selectedPath=Join-Path $capture 'selected-discovery.json'
 if($PrepareOnly){
  foreach($path in @($fullPath,$selectedPath)){if(Test-Path -LiteralPath $path){throw 'Discovery evidence already exists.'}}
  Invoke-FocusedDiscovery -CaseFiles @() -ManifestPath $fullPath
  Invoke-FocusedDiscovery -CaseFiles $caseFiles -ManifestPath $selectedPath
 }
 $full=@(Collect-Specs (Get-Content -LiteralPath $fullPath -Raw|ConvertFrom-Json))
 $selected=@(Collect-Specs (Get-Content -LiteralPath $selectedPath -Raw|ConvertFrom-Json))
 if($full.Count -ne $profile.fullCases -or @($full|Group-Object file).Count -ne $profile.fullFiles -or @($full|Group-Object id|Where-Object Count -ne 1).Count){throw 'Actual full discovery does not match reviewed profile scope.'}
 if($selected.Count -ne $profile.selectedCases -or @($selected|Group-Object id|Where-Object Count -ne 1).Count -or @($selected|Where-Object {$_.id -notin $full.id}).Count){throw 'Actual selected case identities do not match reviewed profile.'}
 if(@(Compare-Object @($caseCounts.Keys) @($selected|Select-Object -ExpandProperty file -Unique) -CaseSensitive).Count){throw 'Actual selected file set changed.'}
 foreach($file in $caseCounts.Keys){if(@($selected|Where-Object file -eq $file).Count -ne $caseCounts[$file]){throw "Actual file selection mismatch: $file"}}
 $manifestHashes=@{full=(Get-FileHash -LiteralPath $fullPath -Algorithm SHA256).Hash;selected=(Get-FileHash -LiteralPath $selectedPath -Algorithm SHA256).Hash}
 if($PrepareOnly){
  $plan=@{serverSocketDiagnostic='OFF';selectionProfile=$profile.name;expectedDiscovery=@{fullCases=$profile.fullCases;fullFiles=$profile.fullFiles;selectedCases=$profile.selectedCases;caseCounts=$caseCounts};runtimeCommit=$RuntimeCommit;entryAssets=@($IndexAsset,$SceneAsset,$ImportWorkerAsset);sources=$sources;dist=$frozenDist;manifests=$manifestHashes;fullCases=$full.Count;fullFiles=@($full|Group-Object file).Count;selected=@($selected|Select-Object id,title,file,line);caseFiles=$caseFiles;settings=@{ack='original default';renderer='SwiftShader';diagnostics='all8OFF';retries=0;trace='on';port=3114;viewport=@(1440,1000);deadlines='original unchanged'}}
  if(Test-Path -LiteralPath (Join-Path $capture 'plan.json')){throw 'Plan already exists.'}
  $plan|ConvertTo-Json -Depth 9|Set-Content -LiteralPath (Join-Path $capture 'plan.json') -Encoding UTF8
  Write-LauncherDiagnostic "PREPARED ONLY runtime=$RuntimeCommit profile=$($profile.name) full=$($full.Count)/$($profile.fullFiles) selected=$($selected.Count) committedPaths=$($sources.Count) compiledPaths=$($frozenDist.Count); no server/browser launched."
  return
 }
 Assert-FocusedPlanHash $SelectionProfile $ExpectedPlanSha256 (Get-FileHash -LiteralPath (Join-Path $capture 'plan.json') -Algorithm SHA256).Hash
 $plan=Get-Content -LiteralPath (Join-Path $capture 'plan.json') -Raw|ConvertFrom-Json
 Assert-FocusedPreparedProfile $plan $profile
 if($plan.runtimeCommit -ne $RuntimeCommit -or @($plan.sources.PSObject.Properties).Count -ne $sources.Count){throw 'Prepared plan identity changed.'}
 if(@(Compare-Object $plan.entryAssets @($IndexAsset,$SceneAsset,$ImportWorkerAsset)).Count){throw 'Prepared entry assets changed.'}
 Assert-Inventory $frozenDist $plan.dist
 foreach($file in $sources.Keys){if($plan.sources.$file.gitBlob -ne $sources[$file].gitBlob -or $plan.sources.$file.sha256 -ne $sources[$file].sha256 -or $plan.sources.$file.bytes -ne $sources[$file].bytes){throw "Prepared committed closure changed: $file"}}
 foreach($key in $manifestHashes.Keys){if($plan.manifests.$key -ne $manifestHashes[$key]){throw 'Prepared actual discovery changed.'}}
 if(@(Compare-Object @($plan.selected|ForEach-Object id) @($selected|ForEach-Object id)).Count){throw 'Prepared selected IDs changed.'}
 Assert-RootSource
 if(Get-FocusedPortListeners){throw 'Isolated port occupied before launch.'}
 $env:PLAYWRIGHT_JSON_OUTPUT_FILE=Join-Path $capture 'report.json'
 if((Test-Path -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE)-or(Test-Path -LiteralPath (Join-Path $capture 'part1'))){throw 'Original attempt evidence exists; no overwrite/retry.'}
 Write-LauncherDiagnostic "LAUNCH profile=$($profile.name) selected=$($selected.Count) runtime=$RuntimeCommit capture=$capture"
 $stdoutPath=Join-Path $capture 'browser-stdout.log';$stderrPath=Join-Path $capture 'browser-stderr.log'
 foreach($path in @($stdoutPath,$stderrPath)){if(Test-Path -LiteralPath $path){throw 'Original process log exists; no overwrite/retry.'}}
 # Only fixed case names and a validated single capture-directory name enter
 # this command. Windows helper windows remain hidden. Both streams stay on D.
 $command='npx playwright test '+($caseFiles -join ' ')+' --retries=0 --trace=on --reporter=line,json --output='+(Join-Path $capture 'part1')
 $browser=Start-Process -FilePath $env:ComSpec -ArgumentList @('/d','/s','/c',('"'+$command+'"')) -WorkingDirectory $snapshot -WindowStyle Hidden -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath -PassThru
 $browserHandle=$browser.Handle
 Remember-OwnedProcesses
 $lastHeartbeat=[DateTime]::UtcNow
 while(!$browser.WaitForExit(1000)){
  Remember-OwnedProcesses
  if(([DateTime]::UtcNow-$lastHeartbeat).TotalSeconds -ge 15){Write-LauncherDiagnostic "BROWSER LIVE pid=$($browser.Id) ownershipSamples=$ownershipSamples";$lastHeartbeat=[DateTime]::UtcNow}
 }
 $browser.WaitForExit()
 Remember-OwnedProcesses
 if($null -eq $browser.ExitCode){throw 'Browser process exit code unavailable; cannot claim a completed run.'}
 $result=[int]$browser.ExitCode
 Get-Content -LiteralPath $stdoutPath -Tail 60|ForEach-Object {Write-LauncherDiagnostic $_}
 Get-Content -LiteralPath $stderrPath -Tail 60|ForEach-Object {Write-LauncherDiagnostic $_}
 Write-LauncherDiagnostic "BROWSER TERMINAL exit=$result"
}catch{
 $result=1
 $executionFailed=$true
 $executionError=$_
 try{
  $errorName=if($PrepareOnly){'preparation-error.json'}else{'browser-execution-error.json'}
  $errorPath=Join-Path $capture $errorName
  Assert-SafeAncestors $errorPath
  if(Test-Path -LiteralPath $errorPath){throw 'Original execution error evidence already exists; never overwrite.'}
  @{message=$executionError.Exception.ToString();position=$executionError.InvocationInfo.PositionMessage;stack=$executionError.ScriptStackTrace}|ConvertTo-Json -Depth 5|Set-Content -LiteralPath $errorPath -Encoding UTF8
 }catch{Write-LauncherDiagnostic -Warning ('Could not retain execution exception: '+$_.Exception.Message)}
 throw
}finally{
 $skippedIdentity=[Collections.Generic.List[object]]::new()
 $remainingOwned=$null;$remainingListeners=$null
 try{
  Remember-OwnedProcesses
  foreach($record in $ownedProcesses.Values){
   $current=Get-CimInstance Win32_Process -Filter "ProcessId=$($record.id)" -ErrorAction SilentlyContinue
   if(Same-Process $current $record){Stop-Process -Id $record.id -ErrorAction SilentlyContinue}
   elseif($current){$skippedIdentity.Add($record);Write-LauncherDiagnostic -Warning "Skipped process $($record.id): creation/parent/command identity no longer matches."}
  }
  $remainingOwned=@(foreach($record in $ownedProcesses.Values){
   $current=Get-CimInstance Win32_Process -Filter "ProcessId=$($record.id)" -ErrorAction SilentlyContinue
   if(Same-Process $current $record){$record}
  })
  if($remainingOwned.Count){$result=1;Write-LauncherDiagnostic -Warning 'Exactly identified owned processes remain after cleanup.'}
  $remainingListeners=@(Get-FocusedPortListeners).Count
  Write-LauncherDiagnostic "CLEANUP remainingPortListeners=$remainingListeners"
  if($remainingListeners){$result=1;Write-LauncherDiagnostic -Warning 'A listener remains; no unproven/reused process will be killed.'}
 }catch{
  $result=1
  # Retain the original cleanup exception before reporting it. Windows
  # PowerShell's warning host can itself throw when the output pipe closes.
  $cleanupError=@{message=$_.Exception.ToString();position=$_.InvocationInfo.PositionMessage;stack=$_.ScriptStackTrace;noBroadKill=$true}
  $cleanupName=if($Prepared){'browser-cleanup-error.json'}else{'cleanup-error.json'}
  $cleanupPath=Join-Path $capture $cleanupName
  try{
   Assert-SafeAncestors $cleanupPath
   if(Test-Path -LiteralPath $cleanupPath){throw 'Cleanup failure evidence already exists; never overwrite it.'}
   $cleanupError|ConvertTo-Json -Depth 5|Set-Content -LiteralPath $cleanupPath -Encoding UTF8
  }catch{Write-LauncherDiagnostic -Warning ('Could not retain cleanup exception: '+$_.Exception.Message)}
  Write-LauncherDiagnostic -Warning "Owned cleanup could not be fully proven; see $cleanupName. No broad process kill will be attempted."
 }
 finally{
  try{if($browser){$browser.Dispose()}}catch{$result=1;Write-LauncherDiagnostic -Warning ('Process disposal failed: '+$_.Exception.Message)}
  try{Pop-Location}catch{$result=1;Write-LauncherDiagnostic -Warning ('Location restoration failed: '+$_.Exception.Message)}
  foreach($name in $names){
   try{[Environment]::SetEnvironmentVariable($name,$prior[$name],'Process')}catch{$result=1;Write-LauncherDiagnostic -Warning ('Environment restoration failed for '+$name+': '+$_.Exception.Message)}
  }
  Write-LauncherDiagnostic 'ENVIRONMENT RESTORED'
  try{Save-LauncherReportingErrors}catch{$result=1;Write-LauncherDiagnostic -Warning ('Could not retain reporting errors: '+$_.Exception.Message)}
  try{
   $receiptName=if($PrepareOnly){'preparation-process-observations.json'}else{'owned-process-observations.json'}
   $receiptPath=Join-Path $capture $receiptName
   Assert-SafeAncestors $receiptPath
   if(Test-Path -LiteralPath $receiptPath){throw 'Ownership receipt already exists; never overwrite.'}
   $phase=if($PrepareOnly){'preparation'}else{'browser'}
   @{phase=$phase;launcherExitCode=$result;executionFailed=$executionFailed;samples=$ownershipSamples;tracked=@($ownedProcesses.Values);skippedIdentity=@($skippedIdentity.ToArray());remainingOwned=$remainingOwned;reportingFailureCount=$script:launcherReportingFailureCount;remainingPortListeners=$remainingListeners;limitation='Periodic live ancestry sampling cannot prove absence of every short-lived double-forked orphan. Null remaining counts mean cleanup observation failed, not absence. Unproven ownership is never grounds for killing.'}|ConvertTo-Json -Depth 6|Set-Content -LiteralPath $receiptPath -Encoding UTF8
  }catch{$result=1;Write-LauncherDiagnostic -Warning ('Could not retain ownership receipt: '+$_.Exception.Message)}
 }
 # PrepareOnly returns from the try body, so the final exit below is skipped.
 # A retained plan is not a successful preparation when cleanup failed.
 if($PrepareOnly -and $result -ne 0 -and !$executionFailed){throw 'Preparation cleanup failed; inspect retained evidence before any separate GO.'}
}
exit $result
