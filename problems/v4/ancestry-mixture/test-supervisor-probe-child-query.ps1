# Offline actual query-builder tests: no CIM, subprocess, data access or kills.
$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'test-standard-json-v2-supervisor-owned-probe.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Probe parse failure'}
foreach($name in @('Require','Path-Bound','Workload-ChildQuery')){
 $definitions=@($ast.FindAll({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst]},$false)|Where-Object Name -eq $name)
 if($definitions.Count -ne 1){throw 'Missing exact helper'}
 . ([scriptblock]::Create($definitions[0].Extent.Text))
}
function Refuses([scriptblock]$Body){$failed=$false;try{& $Body}catch{$failed=$true};if(-not $failed){throw 'Expected rejection'}}
$prefix='SELECT ProcessId,ParentProcessId,CreationDate,ExecutablePath,CommandLine FROM Win32_Process WHERE '
if((Workload-ChildQuery 123 'C:\Program Files\nodejs\node.exe') -cne ($prefix+"ParentProcessId=123 AND Name='node.exe'")){throw 'Expected exact Node parent/name query'}
if((Workload-ChildQuery 456 'C:\Python\python.exe') -cne ($prefix+"ParentProcessId=456 AND Name='python.exe'")){throw 'Expected exact Python parent/name query'}
foreach($bad in @('C:\Python\','C:\Python\bad name.exe',"C:\Python\bad'name.exe",('C:\Python\'+[char]0x130+'.exe'),('C:\Python\'+('x'*129)))){Refuses {Workload-ChildQuery 123 $bad}}
Refuses {Workload-ChildQuery 0 'C:\Python\python.exe'}
Refuses {Workload-ChildQuery 123 'relative.exe'}
[Console]::WriteLine('CHILD_QUERY_OFFLINE_PASS')
