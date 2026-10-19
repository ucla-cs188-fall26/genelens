$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'supervise-technical-crosswalk.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Supervisor parse failed'}
foreach($name in @('Observe-Child','Failure-Bytes','Failure-Stderr','Close-OwnedResources','Apply-DisposalFailures','Resolve-OwnedCleanup','Json-Bytes','Stop-ProvenChild','Assert-SameChild')){$definition=$ast.Find({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq $name},$true);if(-not $definition){throw 'Missing actual helper'};. ([ScriptBlock]::Create($definition.Extent.Text))}
$Utf8=New-Object Text.UTF8Encoding($false,$true)
function Rejects([scriptblock]$Action){$failed=$false;try{& $Action}catch{$failed=$true};if(-not $failed){throw 'Expected rejection'}}
$script:CimQueries=New-Object 'System.Collections.Generic.List[object]'
function Get-CimInstance {param($ClassName,$Filter,$OperationTimeoutSec)$script:CimQueries.Add([pscustomobject]@{className=$ClassName;filter=$Filter;timeout=$OperationTimeoutSec});if($script:CimThrows){throw 'SIMULATED_CIM_FAILURE'};if($null -ne $script:CimRecord){return $script:CimRecord}}
function Fake-Process([bool]$Terminal){$p=[pscustomobject]@{Id=123;HasExited=$Terminal;ExitCode=0;Kills=0};$p|Add-Member ScriptMethod Refresh {}; $p|Add-Member ScriptProperty StartTime {throw 'SIMULATED_FAST_EXIT_STARTTIME'};$p|Add-Member ScriptMethod Kill {$this.Kills++};return $p}
$script:CimRecord=$null;$script:CimThrows=$false
$p=Fake-Process $true;$terminal=Observe-Child $p 'SIMULATED_EXE' 'SIMULATED_ARGS'
if(-not $terminal.alreadyTerminal -or $terminal.identityObserved -ne $false -or $terminal.exitCode -ne 0 -or $terminal.exe -or $terminal.command -or $terminal.parent -or $terminal.startUtc){throw 'Unobserved terminal process invented identity'}
Stop-ProvenChild $p $terminal 'SIMULATED_EXE' 'SIMULATED_ARGS';if($p.Kills){throw 'Terminal process killed'}
$p=Fake-Process $false;Rejects {Observe-Child $p 'SIMULATED_EXE' 'SIMULATED_ARGS'};Rejects {Stop-ProvenChild $p $null 'SIMULATED_EXE' 'SIMULATED_ARGS'};if($p.Kills){throw 'Unproven live process killed'}
$script:CimThrows=$true;$p=Fake-Process $false;Rejects {Observe-Child $p 'SIMULATED_EXE' 'SIMULATED_ARGS'}
$p=Fake-Process $true;$terminal=Observe-Child $p 'SIMULATED_EXE' 'SIMULATED_ARGS';if($terminal.cimFailure -cne 'SIMULATED_CIM_FAILURE' -or $terminal.identityObserved){throw 'Terminal CIM error lost or forged identity'}
$attempts=New-Object 'System.Collections.Generic.List[object]';$attempts.Add([pscustomobject]@{name='prepare-stderr.log';requestedBytes=0;completed=$true});$attempts.Add([pscustomobject]@{name='snapshot.zip';requestedBytes=0;completed=$true})
try{throw 'SIMULATED_ORIGINAL'}catch{$original=$_}
$owned=[pscustomobject]@{failure='SIMULATED_STARTTIME';failureStage='identity';observedPid=123;cleanupUncertain=$true;cleanupFailure='SIMULATED_CLEANUP'}
$raw=Failure-Bytes $original $owned $attempts 0;$record=$Utf8.GetString($raw)|ConvertFrom-Json
if($raw.Length -gt 32768 -or $record.error -cne 'SIMULATED_ORIGINAL' -or $record.attempts.Count -ne 2 -or $record.child.failureStage -cne 'identity' -or $record.child.cleanupFailure -cne 'SIMULATED_CLEANUP' -or $record.child.observedPid -ne 123){throw 'Failure cause/attempt inventory/cleanup diagnostics lost'}
function Json-Bytes($Value){throw 'SIMULATED_SERIALIZATION_FAILURE'}
try{$null=Failure-Bytes $original $owned $attempts 0;throw 'Expected serializer failure'}catch{$marker=$_}
$fallback=Failure-Stderr $original $marker
if(-not $fallback.Contains('SIMULATED_ORIGINAL') -or -not $fallback.Contains('SIMULATED_SERIALIZATION_FAILURE') -or $Utf8.GetByteCount($fallback) -gt 4096){throw 'Serialization failure masked original error'}
# Source guard on the actual outer catch: original record captured before nested
# serialization, marker failure has a bounded stderr fallback, original rethrown.
$source=$ast.Extent.Text
foreach($required in @('$originalError=$_','$markerError=$_','[Console]::Error.WriteLine($diagnostic)','throw $originalError','$AttemptList.ToArray()')){if(-not $source.Contains($required)){throw 'Original error fallback ownership missing'}}
if($source.Contains('attempts=@($Attempts)')){throw 'Generic-list binder hazard returned'}
function Fake-Resource([bool]$Fails){$r=[pscustomobject]@{Calls=0;Fails=$Fails};$r|Add-Member ScriptMethod Dispose {$this.Calls++;if($this.Fails){throw 'SIMULATED_DISPOSAL_FAILURE'}};return $r}
$first=Fake-Resource $true;$second=Fake-Resource $false;$third=Fake-Resource $true
$disposeErrors=Close-OwnedResources @($first,$second,$third)
if($disposeErrors.Count -ne 2 -or $first.Calls -ne 1 -or $second.Calls -ne 1 -or $third.Calls -ne 1){throw 'Dispose failure prevented later resource cleanup'}
$result=[pscustomobject]@{failure='ORIGINAL_IDENTITY_FAILURE';failureStage='identity';cleanupUncertain=$false;cleanupFailure='ORIGINAL_CLEANUP';physicalIOCancellationCertified=$false}
Apply-DisposalFailures $result $disposeErrors
if($result.failure -cne 'ORIGINAL_IDENTITY_FAILURE' -or $result.failureStage -cne 'identity' -or -not $result.cleanupUncertain -or -not $result.cleanupFailure.Contains('ORIGINAL_CLEANUP') -or -not $result.cleanupFailure.Contains('SIMULATED_DISPOSAL_FAILURE') -or $result.physicalIOCancellationCertified){throw 'Disposal masked original failure or certified cleanup'}
$result=[pscustomobject]@{failure=$null;failureStage='drain';cleanupUncertain=$false;cleanupFailure=$null}
Apply-DisposalFailures $result $disposeErrors
if($result.failure -cne 'Owned resource disposal failed' -or $result.failureStage -cne 'dispose' -or -not $result.cleanupUncertain){throw 'Successful child hid failed disposal'}
Apply-DisposalFailures $result @('x'*8192)
if($result.cleanupFailure.Length -gt 4096){throw 'Disposal diagnostic cap failed'}
$script:CimThrows=$true;$p=Fake-Process $true;$cleanup=Resolve-OwnedCleanup $p $null 'SIMULATED_EXE' 'SIMULATED_ARGS' 123
if(-not $cleanup.cleanupUncertain -or $cleanup.cleanupFailure -cne 'SIMULATED_CIM_FAILURE' -or $cleanup.exitCode -ne 0 -or $p.Kills){throw 'Terminal descendant-query failure claimed certain cleanup'}
$script:CimThrows=$false;$script:CimRecord=$null;$cleanup=Resolve-OwnedCleanup $p $null 'SIMULATED_EXE' 'SIMULATED_ARGS' 123
if($cleanup.cleanupUncertain -or $cleanup.exitCode -ne 0){throw 'Terminal clean query was not recognized'}
$query=$script:CimQueries[$script:CimQueries.Count-1]
if($query.className -cne 'Win32_Process' -or $query.filter -cne 'ParentProcessId = 123' -or $query.timeout -ne 2){throw 'Terminal cleanup did not query exact owned descendants within fixed timeout'}
$script:CimRecord=[pscustomobject]@{ProcessId=456;ParentProcessId=123};$cleanup=Resolve-OwnedCleanup $p $null 'SIMULATED_EXE' 'SIMULATED_ARGS' 123
if(-not $cleanup.cleanupUncertain -or $cleanup.cleanupFailure -cne 'Unexpected descendants remain; no broad kill performed' -or $cleanup.exitCode -ne 0 -or $p.Kills){throw 'Actual descendant item granted cleanup certainty or broad kill authority'}
$script:CimRecord=$null
$p=Fake-Process $false;$cleanup=Resolve-OwnedCleanup $p $null 'SIMULATED_EXE' 'SIMULATED_ARGS' 123
if(-not $cleanup.cleanupUncertain -or $p.Kills){throw 'Live unobserved cleanup granted kill authority'}
if($source.IndexOf('$streams=@($process.StandardOutput.BaseStream') -gt $source.IndexOf("`$stage='identity';`$identity=Observe-Child")){throw 'Drain setup follows fragile identity observation'}
Write-Output 'SIMULATED fast-terminal, live fail-closed, exact attempt array and original failure diagnostics PASS; no process/network/filesystem data execution'
