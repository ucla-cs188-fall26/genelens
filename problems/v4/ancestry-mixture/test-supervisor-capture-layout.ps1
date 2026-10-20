# Offline real directory guard fixture only: no children, scientific input or GO.
$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'supervise-standard-json-v2.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Supervisor parse failure'}
foreach($name in @('Assert-That','Ordinary','Path-Identity','Same-Array','Initialize-CaptureGuard','Check-CaptureGuard')){
 $definitions=@($ast.FindAll({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst]},$false)|Where-Object Name -eq $name)
 if($definitions.Count -ne 1){throw 'Missing exact guard helper'}
 . ([scriptblock]::Create($definitions[0].Extent.Text))
}
$root=Join-Path ([IO.Path]::GetTempPath()) ('biolens-capture-layout-'+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($root)
$script:Capture=Join-Path $root 'outer'
$outputParent=Join-Path $root 'output-parent'
[void][IO.Directory]::CreateDirectory($script:Capture)
[void][IO.Directory]::CreateDirectory($outputParent)
$leaf=Join-Path $outputParent 'child-output'
try{
 if([IO.Directory]::Exists($leaf)){throw 'Forbidden precreated inner leaf'}
 Initialize-CaptureGuard $false
 Check-CaptureGuard
 [void][IO.Directory]::CreateDirectory($leaf)
 Check-CaptureGuard
 # Deliberately alter the captured common ancestor via the filesystem. It must
 # still be refused, rather than treating all output-related changes as owned.
 $prior=[IO.Directory]::GetLastWriteTimeUtc($root)
 [IO.Directory]::SetLastWriteTimeUtc($root,$prior.AddSeconds(-10))
 $refused=$false
 try{Check-CaptureGuard}catch{if($_.Exception.Message -cne 'CAPTURE_IDENTITY_CHANGED'){throw};$refused=$true}
 if(-not $refused){throw 'Changed capture ancestor was accepted'}
 [Console]::WriteLine('CAPTURE_LAYOUT_OFFLINE_PASS')
}finally{
 # All exact generated directories retained, including partial failure evidence.
 [Console]::WriteLine('RETAINED_CAPTURE_LAYOUT_FIXTURE:'+$root)
}
