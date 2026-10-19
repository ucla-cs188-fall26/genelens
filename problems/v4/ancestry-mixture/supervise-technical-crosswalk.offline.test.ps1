$ErrorActionPreference='Stop'
$scriptPath=Join-Path $PSScriptRoot 'supervise-technical-crosswalk.ps1'
$tokens=$null;$errors=$null;$ast=[Management.Automation.Language.Parser]::ParseFile($scriptPath,[ref]$tokens,[ref]$errors)
if($errors.Count){throw ($errors|Out-String)}
# Load ONLY pure validation definitions; never invoke main, filesystem, process,
# git, Node or network paths. All records below are explicitly SIMULATED.
foreach($name in @('Assert-Pins','Read-SourcePinsJson','Json-Bytes','Assert-ZipEntries','Assert-SameChild','Set-OwnedEnvironment','Stop-ProvenChild','Hash-Bytes','Verify-Inner')){$node=$ast.Find({param($item)$item -is [Management.Automation.Language.FunctionDefinitionAst] -and $item.Name -ceq $name},$true);if(-not $node){throw 'Missing production validator'};. ([ScriptBlock]::Create($node.Extent.Text))}
$Relative=@('problems/v4/ancestry-mixture/acquire-technical-crosswalk.mjs','problems/v4/ancestry-mixture/inspect-technical-crosswalk.mjs','problems/v4/ancestry-mixture/run-technical-crosswalk-acquisition.mjs')
function Rejects([scriptblock]$Action){$rejected=$false;try{& $Action}catch{$rejected=$true};if(-not $rejected){throw 'Expected fake validation rejection'}}
$pins=@($Relative|ForEach-Object {[pscustomobject]@{path=$_;sha256=('a'*64);bytes=100}});Assert-Pins $pins;Rejects {Assert-Pins @($pins[0],$pins[0],$pins[2])};Rejects {Assert-Pins @($pins[0],$pins[1])}
$parsed=Read-SourcePinsJson (ConvertTo-Json -InputObject $pins -Compress);Assert-Pins $parsed;if($parsed.Count -ne 3){throw 'Actual Windows JSON parser nested the three source records'};Rejects {Read-SourcePinsJson '[]'};Rejects {Read-SourcePinsJson (' '*8193)}
$Utf8=New-Object Text.UTF8Encoding($false,$true)
[object[]]$roundtripPins=@(Read-SourcePinsJson (ConvertTo-Json -InputObject $pins -Compress))
$plan=[pscustomobject]@{status='PREPARED_NO_NETWORK';sourcePins=[object[]]$roundtripPins}
$planJson=$Utf8.GetString((Json-Bytes $plan));$restored=ConvertFrom-Json -InputObject $planJson
if($restored.sourcePins -isnot [Array] -or $restored.sourcePins.Count -ne 3 -or $planJson -notmatch '"sourcePins":\[' -or $planJson.Contains('"value":')){throw 'Actual plan serialization wrapped source pin array'}
Assert-Pins $restored.sourcePins
for($index=0;$index -lt 3;$index++){foreach($field in @('path','sha256','bytes')){if($restored.sourcePins[$index].$field -cne $pins[$index].$field){throw 'Plan roundtrip changed an exact pin field'}};if(@($restored.sourcePins[$index].PSObject.Properties).Count -ne 3){throw 'Plan pin acquired unexpected wrapper fields'}}
Rejects {Read-SourcePinsJson '{"value":[],"Count":3}'}
$entries=@($Relative|ForEach-Object {[pscustomobject]@{FullName=$_;Length=100;ExternalAttributes=0}});$checked=Assert-ZipEntries $entries;if($checked.Count -ne 3){throw 'Fake ZIP exact source census lost'}
foreach($bad in @([pscustomobject]@{FullName='../escape';Length=1;ExternalAttributes=0},[pscustomobject]@{FullName='extra';Length=1;ExternalAttributes=0},[pscustomobject]@{FullName=$Relative[0];Length=65537;ExternalAttributes=0},[pscustomobject]@{FullName=$Relative[0];Length=1;ExternalAttributes=(-1610612736)})){Rejects {Assert-ZipEntries @($entries[1],$entries[2],$bad)}}
$before=[pscustomobject]@{pid=123;startUtc='SIMULATED_START';creation='SIMULATED_CREATION';parent=456;exe='SIMULATED_NODE';command='SIMULATED_ARGS'};Assert-SameChild $before $before
foreach($key in @('pid','startUtc','creation','parent','exe','command')){$after=$before|Select-Object *;$after.$key='CHANGED';Rejects {Assert-SameChild $before $after}}
Write-Output 'SIMULATED pure production validators PASS: pins, ZIP schema/caps/types, exact child identity; no acquisition/process executed'

$info=[pscustomobject]@{EnvironmentVariables=@{NODE_OPTIONS='SIMULATED_PRELOAD';NODE_PATH='SIMULATED_PATH';NODE_TLS_REJECT_UNAUTHORIZED='0';NODE_EXTRA_CA_CERTS='SIMULATED_CA';NODE_USE_ENV_PROXY='1';SSL_CERT_FILE='SIMULATED_SSL';SSL_CERT_DIR='SIMULATED_DIR';KEEP='retained'}}
Set-OwnedEnvironment $info
if($info.EnvironmentVariables.Count -ne 1 -or $info.EnvironmentVariables.KEEP -cne 'retained'){throw 'Child-only environment not hardened'}
function Observe-Child($Process,$Executable,$Arguments){return $script:Observed}
function Fake-Process(){ $value=[pscustomobject]@{HasExited=$false;Kills=0};$value|Add-Member ScriptMethod Kill {$this.Kills++;$this.HasExited=$true};$value|Add-Member ScriptMethod WaitForExit {param($ms)return $this.HasExited};return $value }
$script:Observed=$before;$process=Fake-Process;Stop-ProvenChild $process $before 'SIMULATED_NODE' 'SIMULATED_ARGS';if($process.Kills -ne 1){throw 'Proven fake child was not cleaned'}
$process=Fake-Process;Rejects {Stop-ProvenChild $process $null 'SIMULATED_NODE' 'SIMULATED_ARGS'};if($process.Kills){throw 'Unproven child killed'}
$script:Observed=$before|Select-Object *;$script:Observed.command='CHANGED';$process=Fake-Process;Rejects {Stop-ProvenChild $process $before 'SIMULATED_NODE' 'SIMULATED_ARGS'};if($process.Kills){throw 'Changed identity killed'}

# Verify the actual inner verifier against in-memory file records only.
$Utf8=New-Object Text.UTF8Encoding($false,$true)
$Capture='D:\BioLens-Verification-Archive\technical-crosswalk-supervision-v1';$Inner='D:\BioLens-Verification-Archive\technical-crosswalk-acquisition-v1'
function Assert-CanonicalDirectory($Path){}
function Get-ChildItem {param($LiteralPath,[switch]$Force)return @($script:FakeFiles.Keys|ForEach-Object {[pscustomobject]@{Name=$_;FullName=(Join-Path $Inner $_);PSIsContainer=$false;Attributes=0;Length=$script:FakeFiles[$_].Length}})}
function Read-Bounded($Path,$Cap){$bytes=$script:FakeFiles[([IO.Path]::GetFileName($Path))];if($null -eq $bytes -or $bytes.Length -gt $Cap){throw 'Fake read cap/missing'};return ,$bytes}
function Bytes($Value){return ,$Utf8.GetBytes(($Value|ConvertTo-Json -Depth 12 -Compress)+"`n")}
function Build-InnerFixture(){
 $script:FakeFiles=@{};$source=@($pins|Where-Object {$_.path -cne $Relative[2]}|ForEach-Object {@{url=([Uri](Join-Path (Join-Path $Capture 'source') $_.path)).AbsoluteUri;bytes=$_.bytes;sha256=$_.sha256}})
 $script:FakeFiles['INCOMPLETE.json']=Bytes @{status='INCOMPLETE'};$script:FakeFiles['source-pins.json']=Bytes $source
 $script:FakeFiles['github-ref.json']=Bytes @{ref='refs/heads/master';object=@{type='commit';sha=('a'*40)}}
 $script:FakeFiles['sequence.index.tsv']=$Utf8.GetBytes("SAMPLE_ID`tRUN_ID`n")
 $index=$script:FakeFiles['sequence.index.tsv'];$ref=$script:FakeFiles['github-ref.json']
 $script:FakeFiles['UNREVIEWED-proposal.json']=Bytes @{status='UNREVIEWED_PIN_HEADER_PROPOSAL';evidenceMode='UNREVIEWED';repository='igsr/1000Genomes_data_indexes';path='data_collections/simons_diversity_data/simons_diversity_wgs.sequence.index';commit=('a'*40);url=('https://raw.githubusercontent.com/igsr/1000Genomes_data_indexes/'+('a'*40)+'/data_collections/simons_diversity_data/simons_diversity_wgs.sequence.index');byteLength=$index.Length;sha256=(Hash-Bytes $index);header=@('SAMPLE_ID','RUN_ID');ref=@{url='https://api.github.com/repos/igsr/1000Genomes_data_indexes/git/ref/heads/master';bytes=$ref.Length;sha256=(Hash-Bytes $ref)}}
 $artifacts=@($script:FakeFiles.Keys|ForEach-Object {[pscustomobject]@{name=$_;bytes=$script:FakeFiles[$_].Length;sha256=(Hash-Bytes $script:FakeFiles[$_])}});$sum=($artifacts|Measure-Object -Property bytes -Sum).Sum
 $script:Complete=@{status='COMPLETED_UNREVIEWED';scientificAcceptance=$false;artifacts=$artifacts;requests=2;totalRaw=($index.Length+$ref.Length);attemptedBytes=$sum;committedBytes=$sum;networkDeadlineMs=20000;networkBodiesCompletedWithinDeadline=$true;localIOBound=$false;cancellationCompletionCertified=$false}
 $script:FakeFiles['COMPLETED.json']=Bytes $script:Complete
}
Build-InnerFixture;$null=Verify-Inner $pins
Build-InnerFixture;$script:Complete.artifacts=@($script:Complete.artifacts[0]) * 5;$script:FakeFiles['COMPLETED.json']=Bytes $script:Complete;Rejects {Verify-Inner $pins}
Build-InnerFixture;$script:Complete.totalRaw++;$script:FakeFiles['COMPLETED.json']=Bytes $script:Complete;Rejects {Verify-Inner $pins}
Build-InnerFixture;$proposal=$Utf8.GetString($script:FakeFiles['UNREVIEWED-proposal.json'])|ConvertFrom-Json;$proposal.sha256='b'*64;$script:FakeFiles['UNREVIEWED-proposal.json']=Bytes $proposal
$script:Complete.artifacts|Where-Object name -eq 'UNREVIEWED-proposal.json'|ForEach-Object {$_.bytes=$script:FakeFiles['UNREVIEWED-proposal.json'].Length;$_.sha256=Hash-Bytes $script:FakeFiles['UNREVIEWED-proposal.json']};$script:FakeFiles['COMPLETED.json']=Bytes $script:Complete;Rejects {Verify-Inner $pins}
Write-Output 'SIMULATED cleanup/environment/inner-manifest checks authored; no real process/network executed'
