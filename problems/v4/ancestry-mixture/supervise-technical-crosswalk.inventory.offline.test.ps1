$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'supervise-technical-crosswalk.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Supervisor parse failed'}
$definition=$ast.Find({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq 'Assert-PreparedInventory'},$true)
if(-not $definition){throw 'Missing actual inventory validator'}
. ([ScriptBlock]::Create($definition.Extent.Text))
$Capture='D:\BioLens-Verification-Archive\technical-crosswalk-supervision-v1'
$Relative=@('problems/v4/ancestry-mixture/acquire-technical-crosswalk.mjs','problems/v4/ancestry-mixture/inspect-technical-crosswalk.mjs','problems/v4/ancestry-mixture/run-technical-crosswalk-acquisition.mjs')
function Assert-CanonicalDirectory($Path){}
function Test-Path {param($LiteralPath)return @($script:Entries|Where-Object FullName -CEQ $LiteralPath).Count -gt 0}
function Get-ChildItem {param($LiteralPath,[switch]$Force)return @($script:Entries|Where-Object {[IO.Path]::GetDirectoryName($_.FullName) -ceq $LiteralPath})}
function Read-Bounded($Path,$Cap){$item=@($script:Entries|Where-Object FullName -CEQ $Path);if($item.Count -ne 1 -or $item[0].ReadLength -gt $Cap){throw 'Fake cap/missing violation'};return ,(New-Object byte[] $item[0].ReadLength)}
function Rejects([scriptblock]$Action){$rejected=$false;try{& $Action}catch{$rejected=$true};if(-not $rejected){throw 'Expected fake inventory rejection'}}
function Build-Fixture(){
 $script:Entries=@()
 foreach($name in @('source','source/problems','source/problems/v4','source/problems/v4/ancestry-mixture')){$script:Entries+=,[pscustomobject]@{FullName=(Join-Path $Capture $name);PSIsContainer=$true;Attributes=0}}
 foreach($name in (@('prepare-stderr.log','snapshot.zip','prepared-plan.json')+@($Relative|ForEach-Object {'source/'+$_}))){$script:Entries+=,[pscustomobject]@{FullName=(Join-Path $Capture $name);PSIsContainer=$false;Attributes=0;ReadLength=1;Length=1}}
}
Build-Fixture;if((Assert-PreparedInventory) -ne 6){throw 'Exact six-file prepared accounting changed'}
$script:Entries|Where-Object {$_.FullName.EndsWith('snapshot.zip')}|ForEach-Object {$_.ReadLength=17}
if((Assert-PreparedInventory) -ne 22){throw 'Actual read lengths ignored in favor of stale metadata'}
Build-Fixture;$script:Entries+=,[pscustomobject]@{FullName=(Join-Path $Capture 'extra.bin');PSIsContainer=$false;Attributes=0;ReadLength=1};Rejects {Assert-PreparedInventory}
Build-Fixture;$script:Entries|Where-Object {$_.FullName.EndsWith('snapshot.zip')}|ForEach-Object {$_.Attributes=1024};Rejects {Assert-PreparedInventory}
Build-Fixture;$script:Entries|Where-Object {$_.FullName.EndsWith('snapshot.zip')}|ForEach-Object {$_.ReadLength=262145};Rejects {Assert-PreparedInventory}
Build-Fixture;$script:Entries=@($script:Entries|Where-Object {-not $_.FullName.EndsWith('inspect-technical-crosswalk.mjs')});Rejects {Assert-PreparedInventory}
Write-Output 'SIMULATED exact prepared inventory, actual byte accounting, extra/missing/reparse/cap checks; no process/network/filesystem-data read'
