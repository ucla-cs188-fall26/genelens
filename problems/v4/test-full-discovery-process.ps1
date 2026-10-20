param([ValidateSet('full','focused')][string]$Launcher='full')
# Exercise only the extracted process helper with harmless generated Node output.
# No Playwright, server, browser, dataset, snapshot or census acceptance involved.
$ErrorActionPreference='Stop'
$tokens=$null;$parseErrors=$null
$launcherFile=if($Launcher -eq 'focused'){'run-focused-regressions-frozen.ps1'}else{'run-full-census-frozen.ps1'}
$helperName=if($Launcher -eq 'focused'){'Invoke-FocusedDiscovery'}else{'Invoke-FullDiscovery'}
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot $launcherFile),[ref]$tokens,[ref]$parseErrors)
if($parseErrors.Count){throw 'Launcher parse failed.'}
$definitions=@($ast.FindAll({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $helperName},$true))
if($definitions.Count -ne 1){throw 'Expected exact discovery helper.'}
Invoke-Expression $definitions[0].Extent.Text
$snapshot=Join-Path $env:TEMP ('discovery-helper-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $snapshot|Out-Null
$script:samples=0;$script:exitCode=0
function Assert-SafeAncestors([string]$path){if(!([IO.Path]::GetFullPath($path).StartsWith($snapshot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase))){throw 'Test output escaped its directory.'}}
function Remember-OwnedProcesses{$script:samples++}
function Start-Process{
 param($FilePath,$ArgumentList,$WorkingDirectory,$WindowStyle,$RedirectStandardOutput,$RedirectStandardError,[switch]$PassThru)
 if($WindowStyle -ne 'Hidden'){throw 'Process must be hidden.'}
 if(@($ArgumentList)[0] -ne 'node_modules/@playwright/test/cli.js'){throw 'Unexpected production entrypoint.'}
 $code="process.stderr.write('CONTROLLED_WARNING\n');process.stdout.write('CONTROLLED_STDOUT\n');process.exit($script:exitCode)"
 Microsoft.PowerShell.Management\Start-Process -FilePath $FilePath -ArgumentList @('-e',('"'+$code+'"')) -WorkingDirectory $WorkingDirectory -WindowStyle Hidden -RedirectStandardOutput $RedirectStandardOutput -RedirectStandardError $RedirectStandardError -PassThru
}
$priorManifest=$env:PLAYWRIGHT_JSON_OUTPUT_FILE
try{
 $manifest=Join-Path $snapshot 'success.json';'{}'|Set-Content -LiteralPath $manifest
 & $helperName @() $manifest
 if((Get-Content -LiteralPath ($manifest+'.stderr.log') -Raw).Trim() -ne 'CONTROLLED_WARNING'){throw 'Warning bytes not retained.'}
 if((Get-Content -LiteralPath ($manifest+'.stdout.log') -Raw).Trim() -ne 'CONTROLLED_STDOUT'){throw 'Stdout bytes not retained.'}
 $script:exitCode=7;$manifest=Join-Path $snapshot 'failure.json';'{}'|Set-Content -LiteralPath $manifest
 $rejected=$false;try{& $helperName @('fixture.spec.js') $manifest}catch{$rejected=$true}
 if(!$rejected){throw 'Nonzero child exit accepted.'}
 $script:exitCode=0;$manifest=Join-Path $snapshot 'missing.json';$rejected=$false
 try{& $helperName @() $manifest}catch{$rejected=$true}
 if(!$rejected){throw 'Missing manifest accepted.'}
 if($script:samples -lt 6){throw 'Ownership observation hooks not called.'}
 Write-Output "DISCOVERY PROCESS CHECKS PASSED: warning/exit0, exit7 rejection, missing manifest rejection, hidden process and ownership hooks. Retained fixtures: $snapshot"
}finally{$env:PLAYWRIGHT_JSON_OUTPUT_FILE=$priorManifest}
