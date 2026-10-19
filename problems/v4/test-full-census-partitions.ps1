# Pure helpers only. Never dot-source the launcher body or invoke discovery.
$ErrorActionPreference='Stop'
$tokens=$null;$parseErrors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'run-full-census-frozen.ps1'),[ref]$tokens,[ref]$parseErrors)
if($parseErrors.Count){throw 'Full launcher source parse failed.'}
foreach($name in @('Assert-FullSpecs','Build-WholeFilePartitions','Assert-CaseIdentity')){
 $definitions=@($ast.FindAll({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name},$true))
 if($definitions.Count -ne 1){throw "Expected one pure helper: $name"}
 Invoke-Expression $definitions[0].Extent.Text
}
$checks=0
function Check([bool]$condition,[string]$message){if(!$condition){throw $message};$script:checks++}
function Reject([scriptblock]$action,[string]$message){$rejected=$false;try{& $action}catch{$rejected=$true};Check $rejected $message}
function Cases([string]$file,[int]$count){1..$count|ForEach-Object {[pscustomobject]@{id="$file-case$_";title="Case $_";file=$file;line=$_;tests=@(@{projectId='chromium'})}}}
$inputCases=@((Cases 'z.spec.js' 8)+(Cases 'a.spec.js' 20)+(Cases 'b.spec.js' 10)+(Cases 'large.spec.js' 30))
Assert-FullSpecs $inputCases 68 4;$checks++
$parts=@(Build-WholeFilePartitions $inputCases)
Check ($parts.Count -eq 4) 'Expected deterministic whole-file packing.'
Check ($parts[0].files[0] -ceq 'a.spec.js' -and $parts[0].cases.Count -eq 20) 'Ordinal first file changed.'
Check ($parts[2].wholeFileException -and $parts[2].files.Count -eq 1 -and $parts[2].cases.Count -eq 30) 'Oversized whole-file exception changed.'
foreach($part in $parts){Check ($part.cases.Count -le 24 -or $part.wholeFileException -and $part.files.Count -eq 1) 'Target exceeded without indivisible-file exception.'}
Assert-CaseIdentity $inputCases @($parts|ForEach-Object {$_.cases});$checks++
$packed=@(Build-WholeFilePartitions @((Cases 'a.spec.js' 12)+(Cases 'b.spec.js' 12)+(Cases 'c.spec.js' 1)))
Check ($packed.Count -eq 2 -and $packed[0].cases.Count -eq 24 -and $packed[0].files.Count -eq 2) 'Exact24 target packing changed.'
Reject {Assert-FullSpecs $inputCases 67 4} 'Undeclared census accepted.'
Reject {Assert-FullSpecs $inputCases 68 3} 'Undeclared file count accepted.'
$duplicate=@($inputCases)+@($inputCases[0])
Reject {Assert-FullSpecs $duplicate 69 4} 'Duplicate identity accepted.'
$unsafe=Cases '../bad.spec.js' 1
Reject {Assert-FullSpecs @($unsafe) 1 1} 'Unsafe command filename accepted.'
$changed=@($inputCases|ForEach-Object {$_|ConvertTo-Json -Depth 5|ConvertFrom-Json});$changed[0].line++
Reject {Assert-CaseIdentity $inputCases $changed} 'Changed source metadata accepted.'
Reject {Assert-CaseIdentity $inputCases @($inputCases|Select-Object -Skip 1)} 'Missing partition case accepted.'
Reject {Assert-CaseIdentity $inputCases (@($inputCases|Select-Object -Skip 1)+@($inputCases[1]))} 'Duplicate partition case accepted.'
Write-Output "PURE FULL-PARTITION CHECKS PASSED: $checks. No capture/data/discovery/hash/browser executed."
