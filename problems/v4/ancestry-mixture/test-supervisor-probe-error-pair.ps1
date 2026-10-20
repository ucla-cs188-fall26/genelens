# Offline diagnostic parser only: no supervisor execution, CIM or child process.
$ErrorActionPreference='Stop'
foreach($entry in @(@('supervise-standard-json-v2.ps1','Original-ErrorCode'),@('test-standard-json-v2-supervisor-owned-probe.ps1','Product-ReceiptErrorPair'))){
 $tokens=$null;$errors=$null
 $ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot $entry[0]),[ref]$tokens,[ref]$errors)
 if($errors.Count){throw 'Source parse failure'}
 $defs=@($ast.FindAll({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst]},$false)|Where-Object Name -eq $entry[1])
 if($defs.Count -ne 1){throw 'Missing exact diagnostic helper'}
 . ([scriptblock]::Create($defs[0].Extent.Text))
}
function Parse-Pair([string]$Text){$buffer=[Text.Encoding]::UTF8.GetBytes($Text);return Product-ReceiptErrorPair @{Buffer=$buffer;Count=$buffer.Length}}
if((Parse-Pair "SUPERVISOR_RECEIPT_UNAVAILABLE:CAPTURE_IDENTITY_CHANGED:CAPTURE_IDENTITY_CHANGED`r`n") -cne 'CAPTURE_IDENTITY_CHANGED:CAPTURE_IDENTITY_CHANGED'){throw 'Expected exact finite error pair'}
if((Parse-Pair "SUPERVISOR_RECEIPT_UNAVAILABLE::UNCLASSIFIED`r`n") -cne ':UNCLASSIFIED'){throw 'Expected null-primary classification'}
foreach($bad in @("SUPERVISOR_RECEIPT_UNAVAILABLE:PRIVATE_PATH:PIN_SHA`r`n","SUPERVISOR_RECEIPT_UNAVAILABLE:pin_sha:PIN_SHA`r`n","SUPERVISOR_RECEIPT_UNAVAILABLE:PIN_SHA:PIN_SHA`n","prefix SUPERVISOR_RECEIPT_UNAVAILABLE:PIN_SHA:PIN_SHA`r`n","SUPERVISOR_RECEIPT_UNAVAILABLE:PIN_SHA:PIN_SHA`r`nextra",('x'*1025),('SUPERVISOR_RECEIPT_UNAVAILABLE:'+([char]0x130)+":PIN_SHA`r`n"))){
 if($null -ne (Parse-Pair $bad)){throw 'Unrecognized product stderr must not be disclosed'}
}
[Console]::WriteLine('ERROR_PAIR_OFFLINE_PASS')
