$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'supervise-technical-crosswalk.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Supervisor parse failed'}
foreach($name in @('Canonical-OwnedPath','Assert-ObservedLaunch','Hash-Bytes')){$definition=$ast.Find({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq $name},$true);if(-not $definition){throw 'Missing production helper'};. ([ScriptBlock]::Create($definition.Extent.Text))}
$Utf8=New-Object Text.UTF8Encoding($false,$true)
function Rejects([scriptblock]$Action){$failure=$null;try{& $Action}catch{$failure=$_};if(-not $failure){throw 'Expected simulated identity rejection'};return $failure}
$exe=Canonical-OwnedPath 'C:/Program Files/Git/cmd/git.exe'
if($exe -cne 'C:\Program Files\Git\cmd\git.exe'){throw 'Owned executable did not normalize before launch'}
if((Canonical-OwnedPath 'C:/Safe Room/Code/BioLens Example') -cne 'C:\Safe Room\Code\BioLens Example'){throw 'Working directory did not normalize'}
$argsText='archive --format=zip SIMULATED -- "problems/v4/ancestry-mixture/acquire-technical-crosswalk.mjs"'
$record=[pscustomobject]@{ParentProcessId=$PID;ExecutablePath=$exe;CommandLine=('"'+$exe+'" '+$argsText)}
Assert-ObservedLaunch $record $exe $argsText
$unquoted=$record|Select-Object *;$unquoted.CommandLine=$exe+' '+$argsText;Assert-ObservedLaunch $unquoted $exe $argsText
foreach($change in @('parent','exe','command')){
 $bad=$record|Select-Object *
 if($change -eq 'parent'){$bad.ParentProcessId=$PID+1}
 if($change -eq 'exe'){$bad.ExecutablePath='C:\Unproven\git.exe'}
 if($change -eq 'command'){$bad.CommandLine+=' --UNAPPROVED'}
 $failure=Rejects {Assert-ObservedLaunch $bad $exe $argsText}
 if($failure.Exception.Message -notmatch 'parentMatches=.*exeMatches=.*commandMatches=' -or $failure.Exception.Message -notmatch 'observedCommandSha256=[a-f0-9]{64}' -or $failure.Exception.Message.Contains('--UNAPPROVED')){throw 'Mismatch diagnostic omitted flags/hash or disclosed arbitrary command'}
}
$null=Rejects {Canonical-OwnedPath 'relative/git.exe'};$null=Rejects {Canonical-OwnedPath "C:/bad`npath"}
$source=$ast.Extent.Text;$start=$source.IndexOf('function Run-Owned(');$canonical=$source.IndexOf('$Executable=Canonical-OwnedPath',$start);$launch=$source.IndexOf('$process.Start()',$start)
if($canonical -le $start -or $launch -le $canonical -or $source.Contains('$Record.CommandLine.Replace')){throw 'Canonicalization moved after launch or normalizes observed command'}
Write-Output 'SIMULATED canonical launch path and strict actual-helper identity checks PASS; no process/network/data reads'
