[CmdletBinding(DefaultParameterSetName='Prepare')]
param(
[Parameter(Mandatory,ParameterSetName='Prepare')][switch]$PrepareOnly,
[Parameter(Mandatory,ParameterSetName='Go')][switch]$PreparedGO,
[Parameter(Mandatory)][string]$CaptureDirectory,
[Parameter(ParameterSetName='Prepare',Mandatory)][string]$NodeExe,
[Parameter(ParameterSetName='Prepare',Mandatory)][string]$PythonExe,
[Parameter(ParameterSetName='Prepare',Mandatory)][string]$PrefixPlanPath,
[Parameter(ParameterSetName='Prepare',Mandatory)][ValidatePattern('^[a-f0-9]{64}$')][string]$ExpectedPrefixPlanSha256,
[Parameter(ParameterSetName='Prepare',Mandatory)][ValidateSet('SIMULATED','ROOT_REVIEWED_METADATA')][string]$EvidenceMode,
[Parameter(ParameterSetName='Prepare')][string]$SyntheticRoot,
[Parameter(ParameterSetName='Go',Mandatory)][ValidatePattern('^[a-f0-9]{64}$')][string]$ExpectedPreparedPlanSha256,
[Parameter(ParameterSetName='Go')][switch]$AllowRootReviewedMetadata
)
$ErrorActionPreference='Stop'
function Assert-That($Condition,[string]$Code){if(-not $Condition){throw $Code}}
function Original-ErrorCode($Record){
if($null -eq $Record){return $null}
$codes=@('TOTAL_DEADLINE','PATH_BOUND','SYNTHETIC_PATH_ESCAPE','NONORDINARY_PATH','CAPTURE_CHAIN_BOUND','CAPTURE_UNBOUND','CAPTURE_PARENT_CHANGED','CAPTURE_IDENTITY_CHANGED','PREPARED_INVENTORY_EMPTY','PREPARED_INVENTORY_ENTRY','PREPARED_INVENTORY_EXTRA','HASH_LENGTH','FILE_BOUND','PIN_LENGTH','DESCRIPTOR_LENGTH','IMAGE_IO_BOUND','READ_UNCERTAIN','SHORT_READ','PROBE_UNCERTAIN','EXTRA_READ','PIN_SHA','FILE_CHANGED','ANCESTOR_CHANGED','JSON_BOUND','ASCII_JSON','COMMAND_BOUND','OWNER_IDENTITY','OWNER_HANDLE_BINDING','NO_RETAINED_HANDLE','RETAINED_HANDLE_CHANGED','REFUSED_UNPROVEN_KILL','IDENTITY_PERMITS','MULTIPLE_PID_ROWS','CIM_STRING_BOUND','CIM_FAILED','OUTPUT_ALLOWANCE','OUTPUT_SHORT_READ','OUTPUT_EXTRA_READ','OUTPUT_READBACK','OUTPUT_CHANGED','SERIALIZED_BOUND','STREAM_CAP','PROTOCOL_LINE','PROTOCOL_NONCE','PYTHON_HINT','DRIVER_FAILED','PLAN_SOURCE_ROOT','SOURCE_ROLE_COUNT','SOURCE_ROLE_MISSING','SOURCE_ROLE_PIN','SUPERVISED_CONTRACT','AUTHORITY_MODE','FRESH_CAPTURE','CAPTURE_ROOT','PREFIX_PLAN_SHA','FRESH_INNER','LAUNCH_PINS','PREPARED_SHA','PREPARED_CONTRACT','EXPLICIT_METADATA_GO','MODE','SOURCE_CHANGED','INNER_EXISTS','DRIVER_DATA','START_FAILED','NODE_REPLACED','PYTHON_REPLACED','LATE_UNBOUND_PYTHON','NONTERMINAL_OR_FAILED','LIVE_UNBOUND_OWNER')
$message=$Record.Exception.Message
if($message -is [string] -and $message.Length -le 64 -and $codes -ccontains $message){return $message}
return 'UNCLASSIFIED'
}
function Assert-Time([int]$Until=30000){Assert-That ($script:Clock.ElapsedMilliseconds -lt $Until) 'TOTAL_DEADLINE'}
function Bounded-Path([string]$Value){
Assert-That ($Value.Length -gt 0 -and $Value.Length -le 512 -and [IO.Path]::IsPathRooted($Value) -and $Value -cnotmatch '[\x00-\x1f\x7f-\uffff"]' -and ($Value -split '[\\/]').Count -le 16 -and ($Value -split '[\\/]') -notcontains '..') 'PATH_BOUND'
return [IO.Path]::GetFullPath($Value)
}
function Assert-Under([string]$Child,[string]$Parent){Assert-That ($Child.StartsWith($Parent.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)) 'SYNTHETIC_PATH_ESCAPE'}
function Ordinary($Info,[bool]$Directory){Assert-That (($Info.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0 -and [bool]($Info.Attributes -band [IO.FileAttributes]::Directory) -eq $Directory) 'NONORDINARY_PATH'}
function Path-Identity($Info){return @($Info.FullName,$Info.Attributes,$Info.CreationTimeUtc.Ticks,$Info.LastWriteTimeUtc.Ticks, $(if($Info -is [IO.FileInfo]){$Info.Length}else{0}))}
function Same-Array($A,$B){if($A.Count -ne $B.Count){return $false};for($i=0;$i -lt $A.Count;$i++){if($A[$i] -cne $B[$i]){return $false}};return $true}
function Initialize-CaptureGuard([bool]$Fresh){
$script:CaptureChain=[Collections.Generic.List[object]]::new()
$cursor=$(if($Fresh){[IO.Path]::GetDirectoryName($script:Capture)}else{$script:Capture})
while($cursor){$item=Get-Item -LiteralPath $cursor -Force;Ordinary $item $true;$script:CaptureChain.Add(@{Path=$cursor;Identity=(Path-Identity $item)});$next=[IO.Path]::GetDirectoryName($cursor);if($next -eq $cursor){break};$cursor=$next}
Assert-That ($script:CaptureChain.Count -gt 0 -and $script:CaptureChain.Count -le 16) 'CAPTURE_CHAIN_BOUND'
}
function Check-CaptureGuard([string]$OwnedCreationParent=''){
Assert-That ($null -ne $script:CaptureChain -and $script:CaptureChain.Count -gt 0) 'CAPTURE_UNBOUND'
foreach($entry in $script:CaptureChain){$item=Get-Item -LiteralPath $entry.Path -Force;Ordinary $item $true;$observed=Path-Identity $item
if($entry.Path -ceq $OwnedCreationParent){
for($i=0;$i -lt $observed.Count;$i++){if($i -ne 3){Assert-That ($observed[$i] -ceq $entry.Identity[$i]) 'CAPTURE_PARENT_CHANGED'}}
$entry.Identity=$observed
}else{Assert-That (Same-Array $entry.Identity $observed) 'CAPTURE_IDENTITY_CHANGED'}
}
}
function Bind-CreatedCapture{
Check-CaptureGuard ([IO.Path]::GetDirectoryName($script:Capture))
$item=Get-Item -LiteralPath $script:Capture -Force;Ordinary $item $true
$script:CaptureChain.Insert(0,@{Path=$script:Capture;Identity=(Path-Identity $item)})
Assert-That ($script:CaptureChain.Count -le 16) 'CAPTURE_CHAIN_BOUND'
}
function Assert-PreparedInventory{
Check-CaptureGuard;$enumerator=$null
try{
$enumerator=[IO.Directory]::EnumerateFileSystemEntries($script:Capture).GetEnumerator()
Assert-That ($enumerator.MoveNext()) 'PREPARED_INVENTORY_EMPTY'
$entry=$enumerator.Current;Assert-That ($entry.Length -le 32768 -and [String]::Equals($entry,(Join-Path $script:Capture 'prepared-plan.json'),[StringComparison]::Ordinal)) 'PREPARED_INVENTORY_ENTRY'
Assert-That (-not $enumerator.MoveNext()) 'PREPARED_INVENTORY_EXTRA'
Check-CaptureGuard
}finally{if($enumerator){$enumerator.Dispose()}}
}
function Hex-Bytes([byte[]]$Bytes){
Assert-That ($Bytes.Length -eq 32) 'HASH_LENGTH';$chars=New-Object char[] 64;$alphabet='0123456789abcdef'
for($i=0;$i -lt 32;$i++){$chars[2*$i]=$alphabet[[int]($Bytes[$i] -shr 4)];$chars[2*$i+1]=$alphabet[[int]($Bytes[$i] -band 15)]}
return [string]::new($chars)
}
function Read-Verified([string]$File,[long]$Maximum,$Pin,[bool]$StreamImage=$false){
Assert-Time;$File=Bounded-Path $File;$parents=[Collections.Generic.List[object]]::new();$cursor=[IO.Path]::GetDirectoryName($File)
while($cursor){$item=Get-Item -LiteralPath $cursor -Force;Ordinary $item $true;$parents.Add(@{Path=$cursor;Identity=(Path-Identity $item)});$next=[IO.Path]::GetDirectoryName($cursor);if($next -eq $cursor){break};$cursor=$next}
$before=Get-Item -LiteralPath $File -Force;Ordinary $before $false;Assert-That ($before.Length -gt 0 -and $before.Length -le $Maximum) 'FILE_BOUND'
if($null -ne $Pin){Assert-That ($before.Length -eq $Pin.bytes -and $Pin.sha256 -cmatch '^[a-f0-9]{64}$') 'PIN_LENGTH'}
$identity=Path-Identity $before;$buffer=New-Object byte[] $(if($StreamImage){65536}else{[int]$before.Length+1});$stream=$null;$hash=$null;$primary=$null
try{
$stream=[IO.FileStream]::new($File,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read,4096,[IO.FileOptions]::Asynchronous)
Assert-That ($stream.Length -eq $before.Length) 'DESCRIPTOR_LENGTH';$hash=[Security.Cryptography.IncrementalHash]::CreateHash([Security.Cryptography.HashAlgorithmName]::SHA256);[long]$read=0
while($read -lt $before.Length){Assert-Time;$offset=$(if($StreamImage){0}else{[int]$read});$count=[int][Math]::Min($buffer.Length-$offset,$before.Length-$read);if($StreamImage){$script:ImageRequested+=$count;Assert-That ($script:ImageRequested -le 270532612) 'IMAGE_IO_BOUND'};$task=$stream.ReadAsync($buffer,$offset,$count);Assert-That ($task.Wait([int][Math]::Max(1,30000-$script:Clock.ElapsedMilliseconds))) 'READ_UNCERTAIN';$n=$task.GetAwaiter().GetResult();Assert-That ($n -gt 0) 'SHORT_READ';$hash.AppendData($buffer,$offset,$n);$read+=$n}
if($StreamImage){$script:ImageRequested++;Assert-That ($script:ImageRequested -le 270532612) 'IMAGE_IO_BOUND'};$probe=$stream.ReadAsync($buffer,$(if($StreamImage){0}else{[int]$read}),1);Assert-That ($probe.Wait([int][Math]::Max(1,30000-$script:Clock.ElapsedMilliseconds))) 'PROBE_UNCERTAIN';Assert-That ($probe.GetAwaiter().GetResult() -eq 0) 'EXTRA_READ'
$sha=Hex-Bytes ($hash.GetHashAndReset());if($null -ne $Pin){Assert-That ($sha -ceq $Pin.sha256) 'PIN_SHA'}
$after=Get-Item -LiteralPath $File -Force;Ordinary $after $false;Assert-That ((Same-Array $identity (Path-Identity $after)) -and $stream.Length -eq $before.Length) 'FILE_CHANGED'
foreach($parent in $parents){$item=Get-Item -LiteralPath $parent.Path -Force;Ordinary $item $true;Assert-That (Same-Array $parent.Identity (Path-Identity $item)) 'ANCESTOR_CHANGED'}
return @{Pin=@{bytes=$read;sha256=$sha};Bytes=$(if($StreamImage){$null}else{$buffer});Count=[int]$read}
}catch{$primary=$_;throw}finally{
if($hash){$hash.Dispose()};if($stream){try{$stream.Dispose()}catch{if($null -eq $primary){throw};$script:IoCleanupUncertain=$true}}
}
}
function Decode-Json($Read,[int]$Maximum){Assert-That ($Read.Count -le $Maximum) 'JSON_BOUND';for($i=0;$i -lt $Read.Count;$i++){Assert-That ($Read.Bytes[$i] -le 127) 'ASCII_JSON'};return ([Text.Encoding]::ASCII.GetString($Read.Bytes,0,$Read.Count)|ConvertFrom-Json)}
function Quote-Command([string[]]$Arguments){
$builder=[Text.StringBuilder]::new(24000)
foreach($arg in $Arguments){if($builder.Length){[void]$builder.Append(' ')};[void]$builder.Append('"');$slashes=0
for($i=0;$i -lt $arg.Length;$i++){$ch=$arg[$i];if([int]$ch -eq 92){$slashes++;continue};if([int]$ch -eq 34){[void]$builder.Append([string]::new([char]92,2*$slashes+1))}elseif($slashes){[void]$builder.Append([string]::new([char]92,$slashes))};$slashes=0;[void]$builder.Append($ch);Assert-That ($builder.Length -le 23998) 'COMMAND_BOUND'}
if($slashes){[void]$builder.Append([string]::new([char]92,2*$slashes))};[void]$builder.Append('"');Assert-That ($builder.Length -le 24000) 'COMMAND_BOUND'
};return $builder.ToString()
}
function Test-ProcessIdentity($Observed,$Expected){
if($null -eq $Observed){return $false}
return $Observed.Pid -eq $Expected.Pid -and $Observed.Parent -eq $Expected.Parent -and $Observed.Created -ge $Expected.NotBefore -and $Observed.Created -le $Expected.NotAfter -and (-not $Expected.ContainsKey('ObservedCreated') -or $Observed.Created -eq $Expected.ObservedCreated) -and $Observed.Exe.Length -le 512 -and [String]::Equals([IO.Path]::GetFullPath($Observed.Exe),$Expected.Exe,[StringComparison]::OrdinalIgnoreCase) -and [String]::Equals($Observed.Raw,$Expected.Raw,[StringComparison]::Ordinal)
}
function Bind-ProcessOwner($Process,$Observed,$Expected){
Assert-That (Test-ProcessIdentity $Observed $Expected) 'OWNER_IDENTITY'
$handle=$Process.Handle;$ticks=$Process.StartTime.ToUniversalTime().Ticks
Assert-That (-not $Process.HasExited -and $Process.Id -eq $Expected.Pid -and $handle -ne [IntPtr]::Zero -and ($Observed.Created % 10) -eq 0 -and ($ticks-($ticks % 10)) -eq $Observed.Created) 'OWNER_HANDLE_BINDING'
$Expected.ObservedCreated=$Observed.Created
return @{Process=$Process;Handle=$handle;StartTicks=$ticks}
}
function Stop-ProvenOwner($Owner,$Expected,[scriptblock]$Observe){
Assert-That ($null -ne $Owner) 'NO_RETAINED_HANDLE'
$process=$Owner.Process
if($process.HasExited){return}
Assert-That ($process.Handle -eq $Owner.Handle -and $process.StartTime.ToUniversalTime().Ticks -eq $Owner.StartTicks) 'RETAINED_HANDLE_CHANGED'
$observed=& $Observe $Expected.Pid
Assert-That (Test-ProcessIdentity $observed $Expected) 'REFUSED_UNPROVEN_KILL'
$process.Kill()
}
function Observe-Process([int]$ProcessId,[int]$Until=30000){
Assert-Time $Until;Assert-That ($script:Observations.Count -lt 18) 'IDENTITY_PERMITS';$slot=@{Pid=$ProcessId;Found=$false};$script:Observations.Add($slot)
$tag=[Guid]::NewGuid().ToString('N');$ready='r'+$tag;$complete='c'+$tag;$observer=[System.Management.ManagementOperationObserver]::new();$searcher=$null;$done=$false;$value=$null
$subscription1=Register-ObjectEvent -InputObject $observer -EventName ObjectReady -SourceIdentifier $ready
$subscription2=Register-ObjectEvent -InputObject $observer -EventName Completed -SourceIdentifier $complete
try{
$query='SELECT ProcessId,ParentProcessId,CreationDate,ExecutablePath,CommandLine FROM Win32_Process WHERE ProcessId='+$ProcessId
$searcher=[System.Management.ManagementObjectSearcher]::new('root\cimv2',$query);$searcher.Options.ReturnImmediately=$true;$searcher.Options.Timeout=[TimeSpan]::FromMilliseconds([Math]::Max(1,$Until-$script:Clock.ElapsedMilliseconds));$searcher.Get($observer)
while(-not $done){Assert-Time $Until
foreach($event in @(Get-Event -SourceIdentifier $ready -ErrorAction SilentlyContinue)){
try{Assert-That ($null -eq $value) 'MULTIPLE_PID_ROWS';$o=$event.SourceEventArgs.NewObject;$raw=[string]$o.CommandLine;$exe=[string]$o.ExecutablePath;Assert-That ($raw.Length -le 32768 -and $exe.Length -le 32768) 'CIM_STRING_BOUND'
$created=[System.Management.ManagementDateTimeConverter]::ToDateTime([string]$o.CreationDate).ToUniversalTime().Ticks
$value=@{Pid=[int]$o.ProcessId;Parent=[int]$o.ParentProcessId;Created=$created;Exe=$exe;Raw=$raw}
$encoded=[Text.Encoding]::UTF8.GetBytes($raw);$digest=[Security.Cryptography.SHA256]::Create();try{$slot.RawSha=Hex-Bytes ($digest.ComputeHash($encoded))}finally{$digest.Dispose()};$slot.RawLength=$raw.Length;$slot.Found=$true;$slot.Created=$created;$slot.Parent=$value.Parent
}finally{Remove-Event -EventIdentifier $event.EventIdentifier}
}
foreach($event in @(Get-Event -SourceIdentifier $complete -ErrorAction SilentlyContinue)){try{Assert-That ([int]$event.SourceEventArgs.Status -eq 0) 'CIM_FAILED';$done=$true}finally{Remove-Event -EventIdentifier $event.EventIdentifier}}
if(-not $done){[Threading.Thread]::Sleep(5)}
};return $value
}finally{
if(-not $done){try{$observer.Cancel()}catch{$script:IoCleanupUncertain=$true}}
Unregister-Event -SourceIdentifier $ready -ErrorAction SilentlyContinue;Unregister-Event -SourceIdentifier $complete -ErrorAction SilentlyContinue
foreach($id in @($ready,$complete)){Get-Event -SourceIdentifier $id -ErrorAction SilentlyContinue|Remove-Event -ErrorAction SilentlyContinue}
if($searcher){$searcher.Dispose()}
}
}
function Write-New([string]$Name,[byte[]]$Data,[int]$Count=-1){
if($Count -eq -1){$Count=$Data.Length}
$caps=@{'prepared-plan.json'=32768;'attempt-start.json'=1024;'stdout.log'=4096;'stderr.log'=8192;'terminal.json'=8192;'failed.json'=8192}
Assert-That ($caps.ContainsKey($Name) -and -not $script:Written.Contains($Name) -and $Count -ge 0 -and $Count -le $Data.Length -and $Count -le $caps[$Name] -and $Count -le 65536-$script:OutputUsed) 'OUTPUT_ALLOWANCE'
Check-CaptureGuard
[void]$script:Written.Add($Name);$script:OutputUsed+=$Count;$file=Join-Path $script:Capture $Name;$stream=$null
try{$stream=[IO.FileStream]::new($file,[IO.FileMode]::CreateNew,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None);Check-CaptureGuard $script:Capture;$stream.Write($Data,0,$Count);$stream.Flush($true)
$before=Get-Item -LiteralPath $file -Force;Ordinary $before $false;$identity=Path-Identity $before
$verify=New-Object byte[] ($Count+1);$stream.Position=0;$offset=0
while($offset -lt $Count){Assert-Time;$n=$stream.Read($verify,$offset,$Count-$offset);Assert-That ($n -gt 0) 'OUTPUT_SHORT_READ';$offset+=$n}
Assert-That ($stream.Read($verify,$Count,1) -eq 0) 'OUTPUT_EXTRA_READ'
for($i=0;$i -lt $Count;$i++){Assert-That ($verify[$i] -eq $Data[$i]) 'OUTPUT_READBACK'}
$after=Get-Item -LiteralPath $file -Force;Ordinary $after $false;Assert-That ((Same-Array $identity (Path-Identity $after)) -and $stream.Length -eq $Count) 'OUTPUT_CHANGED';Check-CaptureGuard
}finally{if($stream){$stream.Dispose()}}
}
function Json-Bytes($Value,[int]$Limit){$text=ConvertTo-Json -InputObject $Value -Depth 64 -Compress;$bytes=[Text.Encoding]::UTF8.GetBytes($text);Assert-That ($bytes.Length -le $Limit) 'SERIALIZED_BOUND';return ,$bytes}
function New-Pipe($Stream,[int]$Cap){$buffer=New-Object byte[] ($Cap+1);return @{Stream=$Stream;Bytes=$buffer;Cap=$Cap;Count=0;Parsed=0;Done=$false;Task=$Stream.ReadAsync($buffer,0,$buffer.Length)}}
function Pump-Pipe($Pipe,[bool]$Protocol=$false){
while(-not $Pipe.Done -and $Pipe.Task.IsCompleted){$n=$Pipe.Task.GetAwaiter().GetResult();if($n -eq 0){$Pipe.Done=$true;break};$Pipe.Count+=$n;Assert-That ($Pipe.Count -le $Pipe.Cap) 'STREAM_CAP'
if($Protocol){for($i=$Pipe.Parsed;$i -lt $Pipe.Count;$i++){if($Pipe.Bytes[$i] -eq 10){$length=$i-$Pipe.Parsed;Assert-That ($length -le 2048) 'PROTOCOL_LINE';if($Pipe.Bytes[$Pipe.Parsed] -eq 64){Assert-That ($length -eq 76 -and !$script:AR) 'DRIVER_FAILED';$a=$Pipe.Parsed;for($j=0;$j -lt 64;$j++){Assert-That ($Pipe.Bytes[$a+2+$j] -eq [int]$script:Nonce[$j]) 'PROTOCOL_NONCE'};[long]$rp=0;for($j=66;$j -lt 76;$j++){$b=$Pipe.Bytes[$a+$j];Assert-That ($b -ge 48 -and $b -le 57) 'PYTHON_HINT';$rp=10*$rp+$b-48};Assert-That ($rp -gt 0 -and $rp -le 2147483647) 'PYTHON_HINT';$script:AR=@{P=$Pipe.Bytes[$a+1];Id=[int]$rp;O=$a}}else{$text=[Text.Encoding]::UTF8.GetString($Pipe.Bytes,$Pipe.Parsed,$length);$record=$text|ConvertFrom-Json;Assert-That ($record.nonce -ceq $script:Nonce) 'PROTOCOL_NONCE';if($record.phase -eq 'PYTHON_SPAWN'){Assert-That ($null -eq $script:PythonPid -and $record.pid -gt 0) 'PYTHON_HINT';$script:PythonPid=[int]$record.pid}elseif($record.phase -eq 'TERMINAL'){$script:DriverTerminal=$record}else{throw 'DRIVER_FAILED'};};$Pipe.Parsed=$i+1}}}
$Pipe.Task=$Pipe.Stream.ReadAsync($Pipe.Bytes,$Pipe.Count,$Pipe.Bytes.Length-$Pipe.Count)
}
}
function Io($f){Assert-Time 28000;$t=&$f;Assert-That ($t.Wait([int][Math]::Max(1,28000-$script:Clock.ElapsedMilliseconds))) 'READ_UNCERTAIN';return $t.GetAwaiter().GetResult()}
function Admit-Ready{
$r=$script:AR;$p=$r.P;Assert-That (($p -eq 78 -and $script:AA -eq 0 -and $r.Id -eq $node.Id) -or ($p -eq 80 -and $script:AA -eq 78 -and $r.Id -eq $script:PythonPid)) 'DRIVER_FAILED'
[void](Io {$script:AO.WriteAsync($op.Bytes,$r.O,77)});$b=$script:AB;$n=0
while($n -lt 67){$v=Io {$script:AI.ReadAsync($b,$n,67-$n)};Assert-That ($v -gt 0) 'DRIVER_FAILED';$n+=$v}
Assert-That ($b[0] -eq 33 -and $b[1] -eq $p -and $b[66] -eq 10) 'DRIVER_FAILED'
for($j=0;$j -lt 64;$j++){Assert-That ($b[$j+2] -eq [int]$script:Nonce[$j]) 'PROTOCOL_NONCE'}
if($p -eq 80){Assert-That ((Io {$script:AI.ReadAsync($b,67,1)}) -eq 0) 'DRIVER_FAILED'}
$s=$node.StandardInput.BaseStream;[void](Io {$s.WriteAsync($b,0,67)});[void](Io {$s.FlushAsync()})
if($p -eq 80){$s.Dispose()};$script:AA=$p;$script:AR=$null
}
function Py-Owner{return @{Pid=$script:PythonPid;Parent=$node.Id;Exe=$prepared.pythonExe;Raw=$rawPython;NotBefore=$before;NotAfter=[DateTime]::UtcNow.Ticks}}
function Validate-SourceClosure($Plan,[string]$Root,$Pins){
Assert-That ([String]::Equals((Bounded-Path $Plan.sourceRoot),$Root,[StringComparison]::OrdinalIgnoreCase)) 'PLAN_SOURCE_ROOT'
$roles=@{bootstrap='standard-json-v2-bootstrap.py';accounting='standard-json-v2-entry-accounting.py';resource='standard-json-resource-v2.py';reader='standard-json-v2-pinned-reader.py';output='standard-json-v2-exclusive-output.py';inventory='standard-json-v2-graph-inventory.py';projector='project-technical-targets.py';join='join-technical-source-lines.py';inner='standard-json-v2-inner.py'}
$keys=@($Plan.sourcePins.PSObject.Properties.Name);Assert-That ($keys.Count -eq 9) 'SOURCE_ROLE_COUNT'
foreach($role in $roles.Keys){Assert-That ($keys -ccontains $role) 'SOURCE_ROLE_MISSING';$pin=$Plan.sourcePins.$role;$fields=@($pin.PSObject.Properties.Name);Assert-That ($fields.Count -eq 2 -and $fields -ccontains 'bytes' -and $fields -ccontains 'sha256' -and ($pin.bytes -is [int] -or $pin.bytes -is [long]) -and $pin.bytes -eq $Pins[$roles[$role]].bytes -and $pin.sha256 -ceq $Pins[$roles[$role]].sha256) 'SOURCE_ROLE_PIN'}
}
function Validate-Metadata($Plan,[string]$Mode,[string]$TempRoot){
Validate-SourceClosure $Plan $script:VerifiedRoot $script:VerifiedPins
Assert-That ($Plan.schema -ceq 'biolens-trusted-prefix-plan/1' -and $Plan.contract.schema -ceq 'biolens-trusted-prefix-contract/2' -and $Plan.prepayment.used -eq 17209238 -and $Plan.prepayment.secondaryUsed -eq 13125481) 'SUPERVISED_CONTRACT'
foreach($role in @('authority','projectionAuthority')){$p=Bounded-Path $Plan.$role.path;if($Mode -eq 'SIMULATED'){Assert-Under $p $TempRoot}}
$a=Decode-Json (Read-Verified $Plan.authority.path 16384 $Plan.authority.pin) 16384;$p=Decode-Json (Read-Verified $Plan.projectionAuthority.path 16384 $Plan.projectionAuthority.pin) 16384
Assert-That ($a.schema -ceq 'biolens-technical-candidate-inner-authority/3' -and $a.evidenceMode -ceq $Mode -and $p.evidenceMode -ceq $Mode -and $a.publicationLimit -eq 4128768) 'AUTHORITY_MODE'
if($Mode -eq 'SIMULATED'){foreach($role in @('storedGraph','completed','sentinel','inspection')){Assert-Under (Bounded-Path $a.inputs.$role.path) $TempRoot};Assert-Under (Bounded-Path $Plan.outputLeaf) $TempRoot;Assert-Under (Bounded-Path $a.inventoryAuthority.directory) $TempRoot}
}

$script:Clock=[Diagnostics.Stopwatch]::StartNew();$script:Observations=[Collections.Generic.List[object]]::new();$script:Written=[Collections.Generic.HashSet[string]]::new();$script:OutputUsed=0;$script:ImageRequested=0;$script:IoCleanupUncertain=$false;$script:PythonPid=$null;$script:DriverTerminal=$null;$script:Capture=Bounded-Path $CaptureDirectory
$script:Nonce=[Guid]::NewGuid().ToString('N')+[Guid]::NewGuid().ToString('N');$node=$null;$no=$null;$po=$null;$op=$null;$er=$null;$en=$null;$ep=$null;$original=$null;$launched=$false;$okRun=$false;$prepared=$null
try{
Add-Type -AssemblyName System.Management
$root=Bounded-Path $PSScriptRoot;$sn=@('standard-json-v2-bootstrap.py','standard-json-v2-entry-accounting.py','standard-json-resource-v2.py','standard-json-v2-pinned-reader.py','standard-json-v2-exclusive-output.py','standard-json-v2-graph-inventory.py','project-technical-targets.py','join-technical-source-lines.py','standard-json-v2-inner.py','standard-json-v2-prefix.py','standard-json-v2-owned-caller.mjs','supervise-standard-json-v2.ps1','standard-json-v2-supervised-driver.mjs')
$sp=[ordered]@{};$sd=@{}
foreach($name in $sn){$max=65536;if($name -eq 'standard-json-v2-prefix.py'){$max=8192};if($name -eq 'standard-json-v2-owned-caller.mjs'){$max=16384};if($name -eq 'supervise-standard-json-v2.ps1'){$max=32768};if($name -eq 'standard-json-v2-supervised-driver.mjs'){$max=4096};$read=Read-Verified (Join-Path $root $name) $max $null;$sp[$name]=$read.Pin;if($name -in @('standard-json-v2-prefix.py','standard-json-v2-supervised-driver.mjs')){$sd[$name]=$read}}
$script:VerifiedRoot=$root;$script:VerifiedPins=$sp
if($PrepareOnly){
Assert-That (-not (Test-Path -LiteralPath $script:Capture)) 'FRESH_CAPTURE';$NodeExe=Bounded-Path $NodeExe;$PythonExe=Bounded-Path $PythonExe;$PrefixPlanPath=Bounded-Path $PrefixPlanPath
if($EvidenceMode -eq 'SIMULATED'){$SyntheticRoot=Bounded-Path $SyntheticRoot;Assert-Under $SyntheticRoot (Bounded-Path ([IO.Path]::GetTempPath()));Assert-Under $script:Capture $SyntheticRoot;Assert-Under $PrefixPlanPath $SyntheticRoot}else{Assert-That ([IO.Path]::GetDirectoryName($script:Capture) -ieq 'D:\BioLens-Verification-Archive') 'CAPTURE_ROOT'}
$read=Read-Verified $PrefixPlanPath 16384 $null;Assert-That ($read.Pin.sha256 -ceq $ExpectedPrefixPlanSha256) 'PREFIX_PLAN_SHA';$plan=Decode-Json $read 16384;Validate-Metadata $plan $EvidenceMode $SyntheticRoot
Assert-That (-not (Test-Path -LiteralPath $plan.outputLeaf)) 'FRESH_INNER';$ni=Read-Verified $NodeExe 134217728 $null $true;$pi=Read-Verified $PythonExe 1048576 $null $true
Assert-That ($plan.contract.prefixPin.sha256 -ceq $sp['standard-json-v2-prefix.py'].sha256 -and $plan.contract.prefixPin.bytes -eq $sp['standard-json-v2-prefix.py'].bytes -and $plan.contract.interpreterPin.sha256 -ceq $pi.Pin.sha256 -and $plan.contract.interpreterPin.bytes -eq $pi.Pin.bytes) 'LAUNCH_PINS'
$prepared=@{schema='biolens-owned-standard-json-v2/1';evidenceMode=$EvidenceMode;syntheticRoot=$SyntheticRoot;nodeExe=$NodeExe;nodePin=$ni.Pin;pythonExe=$PythonExe;pythonPin=$pi.Pin;prefixPlan=$PrefixPlanPath;prefixPlanPin=$read.Pin;sourceRoot=$root;sourcePins=$sp;innerLeaf=$plan.outputLeaf;combined=@{total=17209238;secondary=13125481};sourceExecutionProved=$false;scientificAcceptance=$false}
Initialize-CaptureGuard $true;Check-CaptureGuard;[void](New-Item -ItemType Directory -Path $script:Capture);Bind-CreatedCapture;Write-New 'prepared-plan.json' (Json-Bytes $prepared 32768);[Console]::WriteLine('PREPARED_ONLY');exit 0
}
Initialize-CaptureGuard $false;Assert-PreparedInventory
$read=Read-Verified (Join-Path $script:Capture 'prepared-plan.json') 32768 $null;Check-CaptureGuard;Assert-That ($read.Pin.sha256 -ceq $ExpectedPreparedPlanSha256) 'PREPARED_SHA';$prepared=Decode-Json $read 32768;$script:OutputUsed=$read.Count;[void]$script:Written.Add('prepared-plan.json')
Assert-That ($prepared.schema -ceq 'biolens-owned-standard-json-v2/1' -and $prepared.sourceRoot -ieq $root -and $prepared.combined.total -eq 17209238 -and $prepared.combined.secondary -eq 13125481) 'PREPARED_CONTRACT'
if($prepared.evidenceMode -eq 'ROOT_REVIEWED_METADATA'){Assert-That ($AllowRootReviewedMetadata -and [IO.Path]::GetDirectoryName($script:Capture) -ieq 'D:\BioLens-Verification-Archive') 'EXPLICIT_METADATA_GO'}else{Assert-That ($prepared.evidenceMode -eq 'SIMULATED') 'MODE';$tempRoot=Bounded-Path $prepared.syntheticRoot;Assert-Under $tempRoot (Bounded-Path ([IO.Path]::GetTempPath()));Assert-Under $script:Capture $tempRoot}
foreach($name in $sn){Assert-That ($prepared.sourcePins.$name.sha256 -ceq $sp[$name].sha256 -and $prepared.sourcePins.$name.bytes -eq $sp[$name].bytes) 'SOURCE_CHANGED'}
$plan=Decode-Json (Read-Verified $prepared.prefixPlan 16384 $prepared.prefixPlanPin) 16384;Validate-Metadata $plan $prepared.evidenceMode $prepared.syntheticRoot
Assert-That (-not (Test-Path -LiteralPath $prepared.innerLeaf)) 'INNER_EXISTS';[void](Read-Verified $prepared.nodeExe 134217728 $prepared.nodePin $true);[void](Read-Verified $prepared.pythonExe 1048576 $prepared.pythonPin $true)
Write-New 'attempt-start.json' (Json-Bytes @{nonce=$script:Nonce;profile='trustedPrefixContract/2';scientificAcceptance=$false} 1024)
Check-CaptureGuard
$driver=[Text.Encoding]::UTF8.GetString($sd['standard-json-v2-supervised-driver.mjs'].Bytes,0,$sd['standard-json-v2-supervised-driver.mjs'].Count)
$prefix=[Text.Encoding]::ASCII.GetString($sd['standard-json-v2-prefix.py'].Bytes,0,$sd['standard-json-v2-prefix.py'].Count)
$data=ConvertTo-Json -Depth 16 -Compress -InputObject ([ordered]@{schema='biolens-owned-prefix-driver/1';ownerPid=$PID;nonce=$script:Nonce;callerPath=(Join-Path $root 'standard-json-v2-owned-caller.mjs');pythonExecutable=$prepared.pythonExe;interpreterPin=[ordered]@{bytes=$prepared.pythonPin.bytes;sha256=$prepared.pythonPin.sha256};prefixPath=(Join-Path $root 'standard-json-v2-prefix.py');prefixPin=[ordered]@{bytes=$sp['standard-json-v2-prefix.py'].bytes;sha256=$sp['standard-json-v2-prefix.py'].sha256};planPath=$prepared.prefixPlan;planPin=[ordered]@{bytes=$prepared.prefixPlanPin.bytes;sha256=$prepared.prefixPlanPin.sha256};expectedPlanSha256=$prepared.prefixPlanPin.sha256});Assert-That ($data.Length -le 4096) 'DRIVER_DATA'
$arguments=Quote-Command @('--input-type=module','-e',$driver,$data);$rawNode=(Quote-Command @($prepared.nodeExe))+' '+$arguments;$rawPython='"'+$prepared.pythonExe+'" -I -B -c '+(Quote-Command @($prefix))
$start=[Diagnostics.ProcessStartInfo]::new();$start.FileName=$prepared.nodeExe;$start.Arguments=$arguments;$start.WorkingDirectory=$root;$start.UseShellExecute=$false;$start.CreateNoWindow=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true;$start.RedirectStandardInput=$true
foreach($key in @($start.EnvironmentVariables.Keys)){if($key -match '^(NODE_OPTIONS|NODE_PATH|PYTHON.*)$'){$start.EnvironmentVariables.Remove($key)}}
$script:AI=[Console]::OpenStandardInput();$script:AO=[Console]::OpenStandardOutput();$script:AB=New-Object byte[] 68;$script:AA=0;$script:AR=$null
$before=[DateTime]::UtcNow.Ticks;$before-=($before % 10);Assert-Time 28000;$node=[Diagnostics.Process]::new();$node.StartInfo=$start;Assert-That ($node.Start()) 'START_FAILED';$launched=$true;[void]$node.Handle
$op=New-Pipe $node.StandardOutput.BaseStream 4096;$er=New-Pipe $node.StandardError.BaseStream 8192
$en=@{Pid=$node.Id;Parent=$PID;Exe=$prepared.nodeExe;Raw=$rawNode;NotBefore=$before;NotAfter=[DateTime]::UtcNow.Ticks};$nodeSeen=Observe-Process $node.Id 28000;if($nodeSeen){$no=Bind-ProcessOwner $node $nodeSeen $en}
$nextSample=5000;$pythonSeen=$false
while(-not $node.HasExited){Assert-Time 28000;Pump-Pipe $op $true;Pump-Pipe $er
if($script:PythonPid -and -not $ep){$ep=Py-Owner;$seen=Observe-Process $script:PythonPid 28000;if($seen){$candidate=[Diagnostics.Process]::GetProcessById($script:PythonPid);try{$po=Bind-ProcessOwner $candidate $seen $ep;$pythonSeen=$true}finally{if(-not $po){$candidate.Dispose()}}}}
if($script:AR){Assert-That ($(if($script:AR.P -eq 78){!!$no}else{!!$po})) 'OWNER_IDENTITY';Admit-Ready}
if($script:Clock.ElapsedMilliseconds -ge $nextSample){$seen=Observe-Process $node.Id 28000;if($seen){Assert-That (Test-ProcessIdentity $seen $en) 'NODE_REPLACED'};if($ep){$seen=Observe-Process $ep.Pid 28000;if($seen){Assert-That (Test-ProcessIdentity $seen $ep) 'PYTHON_REPLACED'}};$nextSample+=5000};[Threading.Thread]::Sleep(5)
}
while(-not $op.Done -or -not $er.Done){Assert-Time 28000;Pump-Pipe $op $true;Pump-Pipe $er;[Threading.Thread]::Sleep(5)}
if($script:PythonPid -and -not $ep){$ep=Py-Owner;$seen=Observe-Process $script:PythonPid 28000;Assert-That ($null -eq $seen) 'LATE_UNBOUND_PYTHON'}
Assert-That ($script:AA -eq 80 -and $node.ExitCode -eq 0 -and $script:DriverTerminal.status -ceq 'complete' -and $script:DriverTerminal.terminalObserved -eq $true -and $script:DriverTerminal.planSha256 -ceq $prepared.prefixPlanPin.sha256) 'NONTERMINAL_OR_FAILED'
$okRun=$true
}catch{$original=$_}finally{
if($launched){
foreach($pipe in @(@{Value=$op;Protocol=$true},@{Value=$er;Protocol=$false})){if($pipe.Value){try{Pump-Pipe $pipe.Value $pipe.Protocol}catch{$script:IoCleanupUncertain=$true;if($null -eq $original){$original=$_}}}}
if($script:PythonPid -and -not $ep){$ep=Py-Owner}
if(-not $script:DriverTerminal -or $script:DriverTerminal.terminalObserved -ne $true -or $script:DriverTerminal.childMayBeLive -eq $true -or $script:DriverTerminal.cleanupUncertain -eq $true){$script:IoCleanupUncertain=$true}
foreach($binding in @(@{Expected=$ep;Owner=$po},@{Expected=$en;Owner=$no})){$expected=$binding.Expected;if($null -eq $expected){continue};try{if($binding.Owner){if(-not $binding.Owner.Process.HasExited){Stop-ProvenOwner $binding.Owner $expected {param($id)Observe-Process $id 30000};$okRun=$false}}elseif(Observe-Process $expected.Pid 30000){throw 'LIVE_UNBOUND_OWNER'}}catch{$script:IoCleanupUncertain=$true;if($null -eq $original){$original=$_}}}
foreach($expected in @($ep,$en)){if($null -eq $expected){continue};try{if(Observe-Process $expected.Pid 30000){$script:IoCleanupUncertain=$true}}catch{$script:IoCleanupUncertain=$true}}
try{if($op){Write-New 'stdout.log' $op.Bytes $op.Count};if($er){Write-New 'stderr.log' $er.Bytes $er.Count}}catch{if($null -eq $original){$original=$_}}
foreach($pipe in @($op,$er)){if($pipe){try{$pipe.Stream.Dispose()}catch{$script:IoCleanupUncertain=$true}}}
try{$node.StandardInput.BaseStream.Dispose();if($script:AI){$script:AI.Dispose()}}catch{$script:IoCleanupUncertain=$true}
foreach($owner in @($po,$no)){if($owner){try{$owner.Process.Dispose()}catch{$script:IoCleanupUncertain=$true}}};if($node -and -not $no){try{$node.Dispose()}catch{$script:IoCleanupUncertain=$true}}
}
}
try{
if($prepared -and $PreparedGO){foreach($name in $sn){[void](Read-Verified (Join-Path $root $name) ([long]$sp[$name].bytes) $sp[$name])};[void](Read-Verified $prepared.nodeExe 134217728 $prepared.nodePin $true);[void](Read-Verified $prepared.pythonExe 1048576 $prepared.pythonPin $true)}
if($script:CaptureChain){Check-CaptureGuard}
$ok=$okRun -and $null -eq $original -and -not $script:IoCleanupUncertain
$receipt=@{status=$(if($ok){'complete'}else{'failed'});scientificAcceptance=$false;bootstrapSourceGatePassed=$false;innerArtifactsIndependentlyAudited=$false;elapsedMs=$script:Clock.ElapsedMilliseconds;launched=$launched;knownOwnedRemainingUncertain=$script:IoCleanupUncertain;observations=$script:Observations.ToArray();originalErrorType=$(if($original){$original.Exception.GetType().FullName}else{$null});originalErrorCode=(Original-ErrorCode $original);physicalCancellationCertified=$false}
Write-New $(if($ok){'terminal.json'}else{'failed.json'}) (Json-Bytes $receipt 8192)
if($ok){[Console]::WriteLine('SUPERVISION_COMPLETE_ONLY');exit 0};exit 1
}catch{[Console]::Error.WriteLine('SUPERVISOR_RECEIPT_UNAVAILABLE:'+(Original-ErrorCode $original)+':'+(Original-ErrorCode $_));exit 1}
