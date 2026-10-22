# Pure source-extracted regression. Fake git emits supplied lines/exit only.
# No native process, hash, discovery, browser or archive access.
$ErrorActionPreference='Stop'
$sourcePath=Join-Path $PSScriptRoot 'run-full-census-frozen.ps1'
$source=Get-Content -LiteralPath $sourcePath -Raw
$tokens=$null;$parseErrors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile($sourcePath,[ref]$tokens,[ref]$parseErrors)
if($parseErrors.Count){throw 'Full launcher source parse failed.'}
$definitions=@($ast.FindAll({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq 'Assert-FullNativeHashResult'},$true))
if($definitions.Count -gt 1){throw 'Duplicate native hash result authority.'}
if($definitions.Count){
 Invoke-Expression $definitions[0].Extent.Text
 $wiring=[regex]::Match($source,'(?m)^  \$nativeOutput=@\(& git -C \$repo hash-object "--path=\$file" \(Join-Path \$snapshot \$file\)\)\r?\n  \$nativeExit=\$LASTEXITCODE\r?\n  \$actual=Assert-FullNativeHashResult -Lines \$nativeOutput -ExitCode \$nativeExit -Expected \$expected -Path \$file\r?$')
 if(!$wiring.Success){throw 'Actual native hash command/filter or immediate exit capture changed.'}
}
else{
 # Baseline executes the ACTUAL old two statements, including null.Trim order.
 $observed=[regex]::Match($source,'(?m)^  \$actual=\(& git -C \$repo hash-object "--path=\$file" \(Join-Path \$snapshot \$file\)\)\.Trim\(\)\r?\n  if\(\$LASTEXITCODE -or \$actual -ne \$expected\)\{throw "Frozen committed closure differs: \$file"\}')
 if(!$observed.Success){throw 'Reviewed observed hash-result source was not found.'}
 $script:observedHashBlock=[scriptblock]::Create($observed.Value)
}
function Invoke-Fixture($Lines,$ExitCode,[string]$Expected,[string]$Path){
 if(Get-Command Assert-FullNativeHashResult -CommandType Function -ErrorAction SilentlyContinue){return Assert-FullNativeHashResult -Lines $Lines -ExitCode $ExitCode -Expected $Expected -Path $Path}
 $script:fixtureLines=$Lines;$script:fixtureExit=$ExitCode
 function git { $global:LASTEXITCODE=$script:fixtureExit;foreach($row in $script:fixtureLines){$row} }
 $repo='C:\fixture';$snapshot='C:\fixture\snapshot';$file=$Path;$expected=$Expected
 . $script:observedHashBlock
 return $actual
}
$expected='a'*40;$path='src/source with spaces.js';$checks=0
function Reject($Lines,$ExitCode,[string]$Prefix){
 $message=$null
 try{Invoke-Fixture $Lines $ExitCode $expected $path|Out-Null}catch{$message=$_.Exception.Message}
 if(!$message -or !$message.StartsWith($Prefix) -or !$message.Contains($path)){throw "Expected contextual $Prefix failure, got: $message"}
 $script:checks++
}
# Observed nonzero/null must retain PRIMARY native failure, not null.Trim.
Reject $null 128 'Native Git hash failed'
Reject @() 1 'Native Git hash failed'
Reject @($expected) 7 'Native Git hash failed'
Reject @($expected) $null 'Invalid native Git exit status'
Reject @($expected) $false 'Invalid native Git exit status'
Reject @($expected) '' 'Invalid native Git exit status'
Reject $null 0 'Invalid native Git hash output'
Reject @('') 0 'Invalid native Git hash output'
Reject @('malformed') 0 'Invalid native Git hash output'
Reject @($expected,$expected) 0 'Invalid native Git hash output'
Reject @('A'*40) 0 'Invalid native Git hash output'
Reject @('b'*40) 0 'Frozen committed closure differs'
foreach($value in @($expected,(' '+$expected+"`r`n"))){
 $actual=Invoke-Fixture @($value) 0 $expected $path
 if($actual -cne $expected){throw 'Successful exact native hash result changed.'};$checks++
}
Write-Output "PURE NATIVE HASH RESULT CHECKS PASSED: $checks. No native Git or runtime executed."
