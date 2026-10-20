# Offline helper tests only. Does not execute the supervisor body, CIM or a child.
$ErrorActionPreference='Stop'
$file=Join-Path $PSScriptRoot 'supervise-standard-json-v2.ps1'
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile($file,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Supervisor parse failure'}
$allowed=@('Assert-That','Original-ErrorCode','Assert-Time','Bounded-Path','Assert-Under','Ordinary','Path-Identity','Same-Array','Initialize-CaptureGuard','Check-CaptureGuard','Bind-CreatedCapture','Hex-Bytes','Test-ProcessIdentity','Bind-ProcessOwner','Stop-ProvenOwner','Validate-SourceClosure','Quote-Command','Write-New','Json-Bytes')
foreach($name in $allowed){
 $definitions=@($ast.FindAll({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst]},$false)|Where-Object Name -eq $name)
 if($definitions.Count -ne 1){throw "Missing exact helper: $name"}
 . ([scriptblock]::Create($definitions[0].Extent.Text))
}
function Equal($Actual,$Expected){if($Actual -cne $Expected){throw 'Unexpected helper result'}}
function Refuses([scriptblock]$Body){$failed=$false;try{& $Body}catch{$failed=$true};if(-not $failed){throw 'Expected rejection'}}
$script:Clock=[Diagnostics.Stopwatch]::StartNew()
Equal (Bounded-Path 'C:\BioLens\initial\source.py') 'C:\BioLens\initial\source.py'
foreach($bad in @('C:\initial\..\other',('C:\initial\'+[char]0x130),('C:\initial\'+[char]0x17f),('C:\initial\'+[char]10),('C:\initial\"quoted"'))){Refuses {Bounded-Path $bad}}
Equal (Original-ErrorCode ([pscustomobject]@{Exception=[Exception]::new('PIN_SHA')})) 'PIN_SHA'
Equal (Original-ErrorCode ([pscustomobject]@{Exception=[Exception]::new('UNREVIEWED_SECRET')})) 'UNCLASSIFIED'
Equal (Original-ErrorCode ([pscustomobject]@{Exception=[Exception]::new(('x'*5000))})) 'UNCLASSIFIED'
Equal (Quote-Command @('C:\Program Files\node.exe','a b','tail\')) '"C:\Program Files\node.exe" "a b" "tail\\"'
$expected=@{Pid=101;Parent=99;Exe='C:\Program Files\node.exe';Raw='"C:\Program Files\node.exe" "exact"';NotBefore=100;NotAfter=200}
$observed=@{Pid=101;Parent=99;Exe='C:/Program Files/node.exe';Raw=$expected.Raw;Created=150}
Equal (Test-ProcessIdentity $observed $expected) $true
foreach($field in @('Pid','Parent','Exe','Raw','Created')){
 $bad=$observed.Clone();$bad[$field]=switch($field){Pid{102}Parent{98}Exe{'C:\other.exe'}Raw{$expected.Raw+' '}Created{201}}
 Equal (Test-ProcessIdentity $bad $expected) $false
}
Equal (Hex-Bytes (New-Object byte[] 32)) ('0'*64)
$process=[pscustomobject]@{Id=101;Handle=[IntPtr]123;StartTime=[DateTime]::new(159,[DateTimeKind]::Utc);HasExited=$false;Kills=0}
$process|Add-Member ScriptMethod Kill {$this.Kills++}
$owner=Bind-ProcessOwner $process $observed $expected
Equal $expected.ObservedCreated 150
$replacement=$observed.Clone();$replacement.Created=160
Refuses {Stop-ProvenOwner $owner $expected {param($id)$replacement}}
Equal $process.Kills 0
Stop-ProvenOwner $owner $expected {param($id)$observed}
Equal $process.Kills 1
# PID reuse between the observation and Kill still calls ONLY original object.
$replacementProcess=[pscustomobject]@{Kills=0}
Stop-ProvenOwner $owner $expected {param($id)$process.HasExited=$true;return $observed}
Equal $process.Kills 2
Equal $replacementProcess.Kills 0
$process.HasExited=$false;$process.StartTime=[DateTime]::new(169,[DateTimeKind]::Utc)
Refuses {Stop-ProvenOwner $owner $expected {param($id)$observed}}
Equal $process.Kills 2
Refuses {Bind-ProcessOwner $process $observed $expected}
$roles=@{bootstrap='standard-json-v2-bootstrap.py';accounting='standard-json-v2-entry-accounting.py';resource='standard-json-resource-v2.py';reader='standard-json-v2-pinned-reader.py';output='standard-json-v2-exclusive-output.py';inventory='standard-json-v2-graph-inventory.py';projector='project-technical-targets.py';join='join-technical-source-lines.py';inner='standard-json-v2-inner.py'}
$pins=@{};$rolePins=[ordered]@{}
foreach($role in $roles.Keys){$pins[$roles[$role]]=@{bytes=1;sha256=('a'*64)};$rolePins[$role]=[pscustomobject]@{bytes=1;sha256=('a'*64)}}
$plan=[pscustomobject]@{sourceRoot='C:\approved';sourcePins=[pscustomobject]$rolePins}
Validate-SourceClosure $plan 'C:\approved' $pins
$plan.sourceRoot='C:\alternate'
Refuses {Validate-SourceClosure $plan 'C:\approved' $pins}
$plan.sourceRoot='C:\approved';$plan.sourcePins.reader.sha256='b'*64
Refuses {Validate-SourceClosure $plan 'C:\approved' $pins}
$plan.sourcePins.reader.sha256='a'*64;$plan.sourcePins|Add-Member NoteProperty extra ([pscustomobject]@{bytes=1;sha256=('a'*64)})
Refuses {Validate-SourceClosure $plan 'C:\approved' $pins}
$directory=Join-Path ([IO.Path]::GetTempPath()) ('biolens-supervisor-generated-'+[Guid]::NewGuid().ToString('N'))
$directory=[IO.Path]::GetFullPath($directory)
Assert-Under $directory ([IO.Path]::GetFullPath([IO.Path]::GetTempPath()))
[void][IO.Directory]::CreateDirectory($directory)
try{
 $script:Capture=$directory;$script:Written=[Collections.Generic.HashSet[string]]::new();$script:OutputUsed=0
 Initialize-CaptureGuard $false;Check-CaptureGuard
 Refuses {Ordinary ([pscustomobject]@{Attributes=([IO.FileAttributes]::Directory -bor [IO.FileAttributes]::ReparsePoint)}) $true}
 $prior=$script:CaptureChain[0].Identity[2];$script:CaptureChain[0].Identity[2]=$prior-1
 Refuses {Write-New 'failed.json' ([byte[]]@(1))}
 Equal ([IO.File]::Exists((Join-Path $directory 'failed.json'))) $false
 $script:CaptureChain[0].Identity[2]=$prior
 $buffer=[byte[]]@(65,66,67,68)
 Write-New 'stdout.log' $buffer 0
 Equal (Get-Item -LiteralPath (Join-Path $directory 'stdout.log')).Length 0
 Write-New 'stderr.log' $buffer 2
 Equal ([Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes((Join-Path $directory 'stderr.log')))) 'AB'
 Equal $script:OutputUsed 2
 Refuses {Write-New 'stderr.log' $buffer 1}
 Refuses {Write-New 'failed.json' $buffer 5}
 # An exclusive creation failure spends the requested allowance and cannot retry.
 [IO.File]::WriteAllBytes((Join-Path $directory 'terminal.json'),[byte[]]@(0))
 Check-CaptureGuard $directory
 Refuses {Write-New 'terminal.json' $buffer 3}
 Equal $script:OutputUsed 5
 Equal $script:Written.Contains('terminal.json') $true
 Refuses {Write-New 'terminal.json' $buffer 3}
 $script:OutputUsed=65535
 Refuses {Write-New 'failed.json' $buffer 2}
}finally{
 # Exact generated target, exact known files; never recursively delete a path.
 $target=[IO.Path]::GetFullPath($directory)
 Assert-Under $target ([IO.Path]::GetFullPath([IO.Path]::GetTempPath()))
 Assert-That ([IO.Path]::GetFileName($target) -cmatch '^biolens-supervisor-generated-[a-f0-9]{32}$') 'TEST_CLEANUP_TARGET'
 Ordinary (Get-Item -LiteralPath $target -Force) $true
 foreach($name in @('stdout.log','stderr.log','terminal.json')){
  $file=Join-Path $target $name
  if([IO.File]::Exists($file)){Ordinary (Get-Item -LiteralPath $file -Force) $false;[IO.File]::Delete($file)}
 }
 [IO.Directory]::Delete($target,$false)
}
# Character-set validation must not use PowerShell's default IgnoreCase:
# Unicode folding can make an ordinary ASCII i match the forbidden Unicode range.
$probeAst=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'test-standard-json-v2-supervisor-owned-probe.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Probe parse failure'}
foreach($name in @('Require','Path-Bound')){
 $definition=@($probeAst.FindAll({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst]},$false)|Where-Object Name -eq $name)
 if($definition.Count -ne 1){throw 'Missing exact probe helper'}
 . ([scriptblock]::Create($definition[0].Extent.Text))
}
Equal (Path-Bound 'C:\BioLens\initial\source.py') 'C:\BioLens\initial\source.py'
Equal (Path-Bound 'C:\Program Files\nodejs\node.exe') 'C:\Program Files\nodejs\node.exe'
foreach($bad in @('C:\initial\..\other',('C:\initial\'+[char]0x130),('C:\initial\'+[char]0x17f),('C:\initial\'+[char]10),('C:\initial\"quoted"'))){Refuses {Path-Bound $bad}}
[Console]::WriteLine('OFFLINE_HELPERS_ONLY_PASS')
