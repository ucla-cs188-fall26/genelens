# Offline exact refactor-only evidence, NOT admission-protocol equivalence.
$ErrorActionPreference='Stop'
$beforePath=Join-Path $PSScriptRoot 'supervisor-trivia-refactor-after-20261020.ps1.txt'
$afterPath=Join-Path $PSScriptRoot 'supervisor-internal-refactor-before-admission-20261020.ps1.txt'
if((Get-FileHash -LiteralPath $beforePath -Algorithm SHA256).Hash -cne 'AFE169575E0B0213B1CDB73BC1D0A05860FC77053C7DA101ABA4D1AFFD4E3C56'){throw 'Changed trivia baseline'}
if((Get-FileHash -LiteralPath $afterPath -Algorithm SHA256).Hash -cne 'F0BC1EBA1AED5FD88396C1DEC3133F0CA368066AB0A3BEFF84E9F672C533A716'){throw 'Changed internal-refactor evidence'}
$before=[IO.File]::ReadAllText($beforePath,[Text.Encoding]::UTF8)
$after=[IO.File]::ReadAllText($afterPath,[Text.Encoding]::UTF8)
$record='@{Pid=$script:PythonPid;Parent=$node.Id;Exe=$prepared.pythonExe;Raw=$rawPython;NotBefore=$before;NotAfter=[DateTime]::UtcNow.Ticks}'
$helper='function Py-Owner{return '+$record+'}'
if(([regex]::Matches($after,[regex]::Escape($helper))).Count -ne 1 -or ([regex]::Matches($after,[regex]::Escape('$ep=Py-Owner'))).Count -ne 3){throw 'Unexpected record dedup shape'}
$expanded=$after.Replace($helper+"`n",'').Replace('$ep=Py-Owner','$ep='+$record)
$names=@{expectedPython='ep';expectedNode='en';pythonOwner='po';nodeOwner='no';sourceNames='sn';sourcePins='sp';sourceData='sd';outPipe='op';errPipe='er';successful='okRun'}
function Tokens([string]$Text){$tokens=$null;$errors=$null;[void][Management.Automation.Language.Parser]::ParseInput($Text,[ref]$tokens,[ref]$errors);if($errors.Count){throw 'Refactor parse failure'};return @($tokens|Where-Object {$_.Kind -ne [Management.Automation.Language.TokenKind]::Comment -and $_.Kind -ne [Management.Automation.Language.TokenKind]::NewLine})}
$left=@(Tokens $before);$right=@(Tokens $expanded)
if($left.Count -ne $right.Count){throw 'Refactor token count changed'}
for($i=0;$i -lt $left.Count;$i++){
 $text=$left[$i].Text
 if($left[$i].Kind -eq [Management.Automation.Language.TokenKind]::Variable -and $text.StartsWith('$') -and $names.ContainsKey($text.Substring(1))){$text='$'+$names[$text.Substring(1)]}
 if($left[$i].Kind -ne $right[$i].Kind -or $left[$i].TokenFlags -ne $right[$i].TokenFlags -or $text -cne $right[$i].Text){throw 'Unexpected executable/literal change'}
}
[Console]::WriteLine('INTERNAL_REFACTOR_EQUIVALENCE_PASS')
