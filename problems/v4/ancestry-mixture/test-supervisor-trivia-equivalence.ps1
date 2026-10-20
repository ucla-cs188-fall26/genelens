# Offline lexical equivalence only: parse source; never execute either body.
$ErrorActionPreference='Stop'
$reference=Join-Path $PSScriptRoot 'supervisor-trivia-refactor-before-20261020.ps1.txt'
# Freeze this historical trivia-only proof; the admission protocol is a separate
# executable successor and is NOT claimed lexically equivalent to the baseline.
$current=Join-Path $PSScriptRoot 'supervisor-trivia-refactor-after-20261020.ps1.txt'
$pin='14420B8D69D2EB904C8A5115AC21946151980CC780A18780CAC8CD5624087E63'
if((Get-FileHash -LiteralPath $reference -Algorithm SHA256).Hash -cne $pin){throw 'Changed original raw source evidence'}
function Executable-Tokens([string]$Path){
 $tokens=$null;$errors=$null
 [void][Management.Automation.Language.Parser]::ParseFile($Path,[ref]$tokens,[ref]$errors)
 if($errors.Count){throw 'PowerShell source parse failure'}
 return @($tokens|Where-Object {$_.Kind -ne [Management.Automation.Language.TokenKind]::Comment -and $_.Kind -ne [Management.Automation.Language.TokenKind]::NewLine})
}
$before=@(Executable-Tokens $reference);$after=@(Executable-Tokens $current)
if($before.Count -ne $after.Count){throw 'Executable token count changed'}
for($index=0;$index -lt $before.Count;$index++){
 if($before[$index].Kind -ne $after[$index].Kind -or $before[$index].TokenFlags -ne $after[$index].TokenFlags -or $before[$index].Text -cne $after[$index].Text){throw 'Executable token/literal content changed'}
}
if((Get-Item -LiteralPath $current).Length -gt 32768){throw 'Supervisor raw source cap exceeded'}
if((Get-Item -LiteralPath (Join-Path $PSScriptRoot 'supervise-standard-json-v2.ps1')).Length -gt 32768){throw 'Successor raw source cap exceeded'}
[Console]::WriteLine('SUPERVISOR_TRIVIA_EQUIVALENCE_PASS')
