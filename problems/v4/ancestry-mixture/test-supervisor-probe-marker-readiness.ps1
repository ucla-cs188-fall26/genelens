# Offline helper fixture only: no children, CIM, process termination or actual data.
$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'test-standard-json-v2-supervisor-owned-probe.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Probe parse failure'}
foreach($name in @('Require','Hash-Range','Path-Bound','Marker-OwnerLive','Read-Bounded','Json-Read')){
 $definitions=@($ast.FindAll({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst]},$false)|Where-Object Name -eq $name)
 if($definitions.Count -ne 1){throw 'Missing exact helper'}
 . ([scriptblock]::Create($definitions[0].Extent.Text))
}
function Refuses([scriptblock]$Body){$failed=$false;try{& $Body}catch{$failed=$true};if(-not $failed){throw 'Expected rejection'}}
$script:Clock=[Diagnostics.Stopwatch]::StartNew()
$capture=Join-Path ([IO.Path]::GetTempPath()) ('biolens-probe-marker-fixture-'+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($capture)
$marker=Join-Path $capture 'attempt-start.json'
$process=[pscustomobject]@{HasExited=$false;Handle=[IntPtr]123;StartTime=[DateTime]::UtcNow}
$owner=@{Process=$process;Handle=$process.Handle;StartTicks=$process.StartTime.ToUniversalTime().Ticks}
try{
 [IO.File]::WriteAllBytes($marker,[byte[]]@())
 if($null -ne (Read-Bounded $marker 1024 $owner)){throw 'Empty live marker must remain pending'}
 $process.HasExited=$true;Refuses {Read-Bounded $marker 1024 $owner}
 $process.HasExited=$false
 [IO.File]::WriteAllBytes($marker,[Text.Encoding]::ASCII.GetBytes('{'))
 Refuses {Json-Read (Read-Bounded $marker 1024 $owner)}
 [IO.File]::WriteAllBytes($marker,(New-Object byte[] 1025))
 Refuses {Read-Bounded $marker 1024 $owner}
 [IO.File]::WriteAllBytes($marker,[Text.Encoding]::ASCII.GetBytes('{"nonce":"fixture"}'))
 $held=[IO.FileStream]::new($marker,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
 try{if($null -ne (Read-Bounded $marker 1024 $owner)){throw 'Live exclusively held marker must remain pending'}
  $process.HasExited=$true;Refuses {Read-Bounded $marker 1024 $owner}
 }finally{$held.Dispose()}
 $read=Read-Bounded $marker 1024
 if((Json-Read $read).nonce -cne 'fixture'){throw 'Strict completed marker mismatch'}
 Refuses {Read-Bounded $marker 2048 $owner}
 [Console]::WriteLine('MARKER_READINESS_OFFLINE_PASS')
}finally{
 # Preserve generated fixtures even on failure; no recursive cleanup authority.
 [Console]::WriteLine('RETAINED_MARKER_FIXTURE:'+$capture)
}
