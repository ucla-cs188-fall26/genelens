# TEST-ONLY owned generated process probe. No actual metadata invocation authority.
[CmdletBinding()]
param(
 [Parameter(Mandatory)][string]$ProbeRoot,
 [Parameter(Mandatory)][string]$Supervisor,
 [Parameter(Mandatory)][string]$ArgumentsJson,
 [Parameter(Mandatory)][string]$ExpectedSourcesJson,
 [Parameter(Mandatory)][string]$NodeExe,
 [Parameter(Mandatory)][string]$PythonExe,
 [Parameter(Mandatory)][string]$ReceiptPath,
 [switch]$TimerOnlyFixture,
 [ValidateSet('None','PWrongNonce')][string]$AdmissionFault='None'
)
$ErrorActionPreference='Stop'
$script:Clock=[Diagnostics.Stopwatch]::StartNew()
$script:Observations=[Collections.Generic.List[object]]::new()
$script:IoCleanupUncertain=$false
$script:Sources=@{};$script:SourceLimits=@{'supervise-standard-json-v2.ps1'=32768;'standard-json-v2-supervised-driver.mjs'=4096;'standard-json-v2-prefix.py'=8192;'standard-json-v2-owned-caller.mjs'=16384}
$owners=@{};$expected=@{};$terminal=@{};$product=$null;$outPipe=$null;$errPipe=$null
$failure=$null;$productExit=$null;$signal=$null;$delegated=$false;$delegatedClass=$null;$safe=$false;$launched=$false;$cleanupIntervened=$false
$phase='VALIDATE_DATA';$primaryCode=$null;$receiptCode=$null
function Fixed-ProbeError($Record){
 # Finite literal whitelist only: never serialize exception messages or input.
 $codes=@('PROBE_ANCESTOR','PROBE_ANCESTOR_CHANGED','PROBE_ARGUMENT','PROBE_ARGUMENTS','PROBE_ASCII','PROBE_CAPTURE_ARGUMENT','PROBE_CHILD_IDENTITY','PROBE_CIM_CAP','PROBE_CIM_FAILED','PROBE_DATA_CAP','PROBE_DEADLINE','PROBE_DELEGATED_PROOF','PROBE_DELEGATED_RECORDS','PROBE_DISCOVERY_DEADLINE','PROBE_FAKE_DRIVER','PROBE_FILE','PROBE_FILE_CHANGED','PROBE_FRESH_RECEIPT','PROBE_GENERATED_ROOT','PROBE_GROWTH','PROBE_IMPORT','PROBE_MODE','PROBE_MULTIPLE_CHILDREN','PROBE_NONCE','PROBE_PARENT_HANDLE','PROBE_PARENT_IDENTITY','PROBE_PATH','PROBE_PERMITS','PROBE_PIPE_CAP','PROBE_PIPE_DEADLINE','PROBE_PLAN_ARGUMENT','PROBE_PLAN_SCOPE','PROBE_PREPARED_MODE','PROBE_RECEIPT_CAP','PROBE_RECEIPT_DEADLINE','PROBE_RECEIPT_TEXT','PROBE_SCOPE','PROBE_SHORT','PROBE_SIMULATED','PROBE_SOURCE_CHANGED','PROBE_SOURCE_KEYS','PROBE_SOURCE_PARSE','PROBE_SOURCE_PIN','PROBE_SOURCE_ROLE','PROBE_START','PROBE_WORK_DEADLINE','TOTAL_DEADLINE','PATH_BOUND','NONORDINARY_PATH','HASH_LENGTH','COMMAND_BOUND','OWNER_IDENTITY','OWNER_HANDLE_BINDING','NO_RETAINED_HANDLE','RETAINED_HANDLE_CHANGED','REFUSED_UNPROVEN_KILL','IDENTITY_PERMITS','MULTIPLE_PID_ROWS','CIM_STRING_BOUND','CIM_FAILED')
 if($codes -ccontains $Record.Exception.Message){return [string]$Record.Exception.Message}
 if($Record.FullyQualifiedErrorId -ceq 'InvalidJson,Microsoft.PowerShell.Commands.ConvertFromJsonCommand'){return 'INVALID_JSON'}
 return 'UNCLASSIFIED'
}
function Require($Condition,[string]$Code){if(-not $Condition){throw $Code}}
function Hash-Range([byte[]]$Buffer,[int]$Count){
 $hash=[Security.Cryptography.SHA256]::Create();try{$digest=$hash.ComputeHash($Buffer,0,$Count)}finally{$hash.Dispose()}
 $chars=New-Object char[] 64;$alphabet='0123456789abcdef'
 for($i=0;$i -lt 32;$i++){$chars[2*$i]=$alphabet[[int]($digest[$i] -shr 4)];$chars[2*$i+1]=$alphabet[[int]($digest[$i] -band 15)]}
 return [string]::new($chars)
}
function Path-Bound([string]$Path){Require ($Path.Length -gt 0 -and $Path.Length -le 512 -and [IO.Path]::IsPathRooted($Path) -and $Path -cnotmatch '[\x00-\x1f\x7f-\uffff"]' -and ($Path -split '[\\/]').Count -le 16 -and ($Path -split '[\\/]') -notcontains '..') 'PROBE_PATH';return [IO.Path]::GetFullPath($Path)}
function Within([string]$Path,[string]$Root){Require ($Path.StartsWith($Root.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)) 'PROBE_SCOPE'}
function Marker-OwnerLive($Owner){
 if($null -eq $Owner -or $Owner.Process.HasExited){return $false}
 Require ($Owner.Process.Handle -eq $Owner.Handle -and $Owner.Process.StartTime.ToUniversalTime().Ticks -eq $Owner.StartTicks) 'PROBE_PARENT_HANDLE'
 return $true
}
function Read-Bounded([string]$Path,[int]$Limit,$PendingMarkerOwner=$null){
 Require ($script:Clock.ElapsedMilliseconds -lt 55000) 'PROBE_DEADLINE';$Path=Path-Bound $Path
 if($null -ne $PendingMarkerOwner){Require ($Limit -eq 1024 -and $Path -ceq (Join-Path $capture 'attempt-start.json')) 'PROBE_SCOPE'}
 $parents=[Collections.Generic.List[object]]::new();$cursor=[IO.Path]::GetDirectoryName($Path)
 while($cursor){$info=Get-Item -LiteralPath $cursor -Force;Require (($info.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0 -and $info.PSIsContainer) 'PROBE_ANCESTOR';$parents.Add(@{Path=$cursor;Creation=$info.CreationTimeUtc.Ticks;Attributes=$info.Attributes});$cursor=[IO.Path]::GetDirectoryName($cursor)}
 $before=Get-Item -LiteralPath $Path -Force;Require (-not $before.PSIsContainer -and ($before.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0 -and $before.Length -le $Limit) 'PROBE_FILE'
 if($before.Length -eq 0 -and (Marker-OwnerLive $PendingMarkerOwner)){return $null}
 Require ($before.Length -gt 0) 'PROBE_FILE'
 $stream=$null
 try{
  try{$stream=[IO.FileStream]::new($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)}catch{
   $io=$_.Exception;if($io -is [Management.Automation.MethodInvocationException]){$io=$io.InnerException}
   if($io -is [IO.IOException] -and (($io.HResult -band 65535) -eq 32 -or ($io.HResult -band 65535) -eq 33) -and (Marker-OwnerLive $PendingMarkerOwner)){return $null};throw
  }
  $buffer=New-Object byte[] ([int]$before.Length+1);$offset=0
  while($offset -lt $before.Length){Require ($script:Clock.ElapsedMilliseconds -lt 55000) 'PROBE_DEADLINE';$n=$stream.Read($buffer,$offset,[int]$before.Length-$offset);Require ($n -gt 0) 'PROBE_SHORT';$offset+=$n}
  Require ($stream.Read($buffer,$offset,1) -eq 0 -and $stream.Length -eq $before.Length) 'PROBE_GROWTH'
  $sha=Hash-Range $buffer $offset;$after=Get-Item -LiteralPath $Path -Force
  Require ($after.Length -eq $before.Length -and $after.CreationTimeUtc.Ticks -eq $before.CreationTimeUtc.Ticks -and $after.LastWriteTimeUtc.Ticks -eq $before.LastWriteTimeUtc.Ticks -and $after.Attributes -eq $before.Attributes) 'PROBE_FILE_CHANGED'
  foreach($parent in $parents){$info=Get-Item -LiteralPath $parent.Path -Force;Require ($info.PSIsContainer -and $info.Attributes -eq $parent.Attributes -and $info.CreationTimeUtc.Ticks -eq $parent.Creation) 'PROBE_ANCESTOR_CHANGED'}
  return @{Bytes=$buffer;Count=$offset;Pin=@{bytes=$offset;sha256=$sha}}
 }finally{if($stream){$stream.Dispose()}}
}
function Json-Read($Read){for($i=0;$i -lt $Read.Count;$i++){Require ($Read.Bytes[$i] -le 127) 'PROBE_ASCII'};return ([Text.Encoding]::ASCII.GetString($Read.Bytes,0,$Read.Count)|ConvertFrom-Json)}
function New-ProbePipe($Stream){$buffer=New-Object byte[] 1025;return @{Stream=$Stream;Buffer=$buffer;Count=0;Done=$false;Task=$Stream.ReadAsync($buffer,0,1025)}}
function Pump-ProbePipe($Pipe){while(-not $Pipe.Done -and $Pipe.Task.IsCompleted){$n=$Pipe.Task.GetAwaiter().GetResult();if($n -eq 0){$Pipe.Done=$true;break};$Pipe.Count+=$n;Require ($Pipe.Count -le 1024) 'PROBE_PIPE_CAP';$Pipe.Task=$Pipe.Stream.ReadAsync($Pipe.Buffer,$Pipe.Count,$Pipe.Buffer.Length-$Pipe.Count)}}
function Match-Signal($Pipe,[string]$Text,[int]$Offset=0){if($Pipe.Count-$Offset -ne $Text.Length+2){return $false};for($i=0;$i -lt $Text.Length;$i++){if($Pipe.Buffer[$Offset+$i] -ne [int]$Text[$i]){return $false}};return $Pipe.Buffer[$Offset+$Text.Length] -eq 13 -and $Pipe.Buffer[$Offset+$Text.Length+1] -eq 10}
function Read-AdmissionReady($Pipe,[int]$Offset,[int]$Previous,[string]$Nonce){
 if($Pipe.Count-$Offset -lt 77 -or $Pipe.Buffer[$Offset] -ne 64){return $null}
 $phase=$Pipe.Buffer[$Offset+1];Require (($Previous -eq 0 -and $phase -eq 78) -or ($Previous -eq 78 -and $phase -eq 80)) 'PROBE_CHILD_IDENTITY'
 Require ($Nonce.Length -eq 64 -and $Pipe.Buffer[$Offset+76] -eq 10) 'PROBE_NONCE'
 for($i=0;$i -lt 64;$i++){Require ($Pipe.Buffer[$Offset+2+$i] -eq [int]$Nonce[$i]) 'PROBE_NONCE'}
 [long]$childId=0;for($i=66;$i -lt 76;$i++){$v=$Pipe.Buffer[$Offset+$i];Require ($v -ge 48 -and $v -le 57) 'PROBE_CHILD_IDENTITY';$childId=10*$childId+$v-48}
 Require ($childId -gt 0 -and $childId -le 2147483647) 'PROBE_CHILD_IDENTITY'
 return @{Phase=$phase;Pid=[int]$childId}
}
function New-AdmissionRelease([int]$Phase,[string]$Nonce){
 Require (($Phase -eq 78 -or $Phase -eq 80) -and $Nonce.Length -eq 64) 'PROBE_NONCE'
 $bytes=New-Object byte[] 67;$bytes[0]=33;$bytes[1]=$Phase;$bytes[66]=10
 for($i=0;$i -lt 64;$i++){$bytes[$i+2]=[byte][int]$Nonce[$i]};return ,$bytes
}
function Product-ReceiptErrorPair($Pipe){
 if($null -eq $Pipe -or $Pipe.Count -lt 1 -or $Pipe.Count -gt 1024){return $null}
 for($i=0;$i -lt $Pipe.Count;$i++){if($Pipe.Buffer[$i] -gt 127){return $null}}
 $text=[Text.Encoding]::ASCII.GetString($Pipe.Buffer,0,$Pipe.Count)
 if(-not $text.EndsWith("`r`n",[StringComparison]::Ordinal)){return $null}
 $parts=$text.Substring(0,$text.Length-2).Split(':')
 if($parts.Count -ne 3 -or $parts[0] -cne 'SUPERVISOR_RECEIPT_UNAVAILABLE'){return $null}
 foreach($code in @($parts[1],$parts[2])){
  if($code -ceq ''){continue}
  $classified=Original-ErrorCode ([pscustomobject]@{Exception=[Exception]::new($code)})
  if($classified -cne $code){return $null}
 }
 return $parts[1]+':'+$parts[2]
}
function Workload-ChildQuery([int]$ParentId,[string]$ExpectedExecutable){
 Require ($ParentId -gt 0) 'PROBE_PARENT_IDENTITY'
 $leaf=[IO.Path]::GetFileName((Path-Bound $ExpectedExecutable))
 Require ($leaf.Length -gt 0 -and $leaf.Length -le 128 -and $leaf -cmatch '^[A-Za-z0-9_.-]+$') 'PROBE_CHILD_IDENTITY'
 return "SELECT ProcessId,ParentProcessId,CreationDate,ExecutablePath,CommandLine FROM Win32_Process WHERE ParentProcessId=$ParentId AND Name='$leaf'"
}
function Observe-OneDirectChild($ParentOwner,$ParentExpected,[string]$ExpectedExecutable){
 if($ParentOwner.Process.HasExited){return $null}
 Require ($ParentOwner.Process.Handle -eq $ParentOwner.Handle -and $ParentOwner.Process.StartTime.ToUniversalTime().Ticks -eq $ParentOwner.StartTicks) 'PROBE_PARENT_HANDLE'
 $parent=Observe-Process $ParentExpected.Pid 40000;Require (Test-ProcessIdentity $parent $ParentExpected) 'PROBE_PARENT_IDENTITY'
 Require ($script:Observations.Count -lt 18) 'PROBE_PERMITS';$slot=@{Pid=0;Parent=$ParentExpected.Pid;Found=$false};$script:Observations.Add($slot)
 $observer=[System.Management.ManagementOperationObserver]::new();$searcher=$null;$done=$false;$value=$null;$tag=[Guid]::NewGuid().ToString('N');$ready='probeR'+$tag;$complete='probeC'+$tag
 $s1=Register-ObjectEvent -InputObject $observer -EventName ObjectReady -SourceIdentifier $ready
 $s2=Register-ObjectEvent -InputObject $observer -EventName Completed -SourceIdentifier $complete
 try{
  $query=Workload-ChildQuery $ParentExpected.Pid $ExpectedExecutable
  $searcher=[System.Management.ManagementObjectSearcher]::new('root\cimv2',$query);$searcher.Options.ReturnImmediately=$true;$searcher.Options.Timeout=[TimeSpan]::FromMilliseconds([Math]::Max(1,40000-$script:Clock.ElapsedMilliseconds));$searcher.Get($observer)
  while(-not $done){Require ($script:Clock.ElapsedMilliseconds -lt 40000) 'PROBE_DISCOVERY_DEADLINE'
   foreach($event in @(Get-Event -SourceIdentifier $ready -ErrorAction SilentlyContinue)){try{
    Require ($null -eq $value) 'PROBE_MULTIPLE_CHILDREN';$o=$event.SourceEventArgs.NewObject;$raw=[string]$o.CommandLine;$exe=[string]$o.ExecutablePath;Require ($raw.Length -le 32768 -and $exe.Length -le 32768) 'PROBE_CIM_CAP'
    $value=@{Pid=[int]$o.ProcessId;Parent=[int]$o.ParentProcessId;Created=[System.Management.ManagementDateTimeConverter]::ToDateTime([string]$o.CreationDate).ToUniversalTime().Ticks;Exe=$exe;Raw=$raw}
    $rawBytes=[Text.Encoding]::UTF8.GetBytes($raw);$slot.Pid=$value.Pid;$slot.Created=$value.Created;$slot.RawLength=$raw.Length;$slot.RawSha=Hash-Range $rawBytes $rawBytes.Length;$slot.Found=$true
   }finally{Remove-Event -EventIdentifier $event.EventIdentifier}}
   foreach($event in @(Get-Event -SourceIdentifier $complete -ErrorAction SilentlyContinue)){try{Require ([int]$event.SourceEventArgs.Status -eq 0) 'PROBE_CIM_FAILED';$done=$true}finally{Remove-Event -EventIdentifier $event.EventIdentifier}}
   if(-not $done){[Threading.Thread]::Sleep(5)}
  };return $value
 }finally{
  if(-not $done){try{$observer.Cancel()}catch{$script:IoCleanupUncertain=$true}}
  Unregister-Event -SourceIdentifier $ready -ErrorAction SilentlyContinue;Unregister-Event -SourceIdentifier $complete -ErrorAction SilentlyContinue
  foreach($id in @($ready,$complete)){Get-Event -SourceIdentifier $id -ErrorAction SilentlyContinue|Remove-Event -ErrorAction SilentlyContinue};if($searcher){$searcher.Dispose()}
 }
}
function Bind-Discovered($Observed,$Expected){
 Require (Test-ProcessIdentity $Observed $Expected) 'PROBE_CHILD_IDENTITY'
 $candidate=[Diagnostics.Process]::GetProcessById($Observed.Pid);$bound=$null
 try{$bound=Bind-ProcessOwner $candidate $Observed $Expected;return $bound}finally{if(-not $bound){$candidate.Dispose()}}
}
try{
 Require ($ArgumentsJson.Length+$ExpectedSourcesJson.Length -le 4096 -and $ArgumentsJson -cnotmatch '[^\x00-\x7f]' -and $ExpectedSourcesJson -cnotmatch '[^\x00-\x7f]') 'PROBE_DATA_CAP'
 $phase='PATHS'
 $ProbeRoot=Path-Bound $ProbeRoot;Within $ProbeRoot (Path-Bound ([IO.Path]::GetTempPath()));Require ([IO.Path]::GetFileName($ProbeRoot) -cmatch '^biolens-supervisor-probe-[A-Za-z0-9_-]+$') 'PROBE_GENERATED_ROOT'
 $Supervisor=Path-Bound $Supervisor;Within $Supervisor $ProbeRoot;$ReceiptPath=Path-Bound $ReceiptPath;Within $ReceiptPath $ProbeRoot;Require (-not [IO.File]::Exists($ReceiptPath)) 'PROBE_FRESH_RECEIPT'
 $NodeExe=Path-Bound $NodeExe;$PythonExe=Path-Bound $PythonExe;$source=[IO.Path]::GetDirectoryName($Supervisor)
 $phase='SOURCE_PINS'
 $pins=$ExpectedSourcesJson|ConvertFrom-Json;Require (@($pins.PSObject.Properties).Count -eq 4) 'PROBE_SOURCE_KEYS'
 foreach($name in $script:SourceLimits.Keys){Require ($pins.PSObject.Properties.Name -ccontains $name) 'PROBE_SOURCE_ROLE';$read=Read-Bounded (Join-Path $source $name) $script:SourceLimits[$name];Require ($read.Pin.bytes -eq $pins.$name.bytes -and $read.Pin.sha256 -ceq $pins.$name.sha256) 'PROBE_SOURCE_PIN';$script:Sources[$name]=$read}
 $phase='PARSE_IMPORTS'
 $raw=$script:Sources['supervise-standard-json-v2.ps1'];$text=[Text.Encoding]::UTF8.GetString($raw.Bytes,0,$raw.Count);$tokens=$null;$errors=$null;$ast=[Management.Automation.Language.Parser]::ParseInput($text,[ref]$tokens,[ref]$errors);Require ($errors.Count -eq 0) 'PROBE_SOURCE_PARSE'
 $imports=@('Assert-That','Original-ErrorCode','Assert-Time','Bounded-Path','Ordinary','Path-Identity','Same-Array','Hex-Bytes','Quote-Command','Test-ProcessIdentity','Bind-ProcessOwner','Stop-ProvenOwner','Observe-Process')
 foreach($name in $imports){$defs=@($ast.FindAll({param($n)$n -is [Management.Automation.Language.FunctionDefinitionAst]},$false)|Where-Object Name -eq $name);Require ($defs.Count -eq 1) 'PROBE_IMPORT';. ([scriptblock]::Create($defs[0].Extent.Text))}
 Add-Type -AssemblyName System.Management
 $phase='ARGUMENT_JSON'
 $argsData=$ArgumentsJson|ConvertFrom-Json;Require ($argsData -is [array] -and $argsData.Count -ge 4 -and $argsData.Count -le 20) 'PROBE_ARGUMENTS'
 foreach($arg in $argsData){Require ($arg -is [string] -and $arg.Length -le 512 -and $arg -cnotmatch '[\x00-\x1f\x7f-\uffff]') 'PROBE_ARGUMENT'}
 Require ($argsData[0] -ceq '-CaptureDirectory') 'PROBE_CAPTURE_ARGUMENT';$capture=Path-Bound $argsData[1];Within $capture $ProbeRoot
 $prepare=$argsData -ccontains '-PrepareOnly';$go=$argsData -ccontains '-PreparedGO';Require ($prepare -xor $go) 'PROBE_MODE'
 Require ($AdmissionFault -ceq 'None' -or ($go -and -not $TimerOnlyFixture)) 'PROBE_MODE'
 if($prepare){Require (($argsData -ccontains 'SIMULATED') -and -not ($argsData -ccontains 'ROOT_REVIEWED_METADATA')) 'PROBE_SIMULATED';$index=[Array]::IndexOf($argsData,'-PrefixPlanPath');Require ($index -ge 0 -and $index+1 -lt $argsData.Count) 'PROBE_PLAN_ARGUMENT';$planPath=Path-Bound $argsData[$index+1]}
 else{$prepared=Json-Read (Read-Bounded (Join-Path $capture 'prepared-plan.json') 32768);Require ($prepared.evidenceMode -ceq 'SIMULATED' -and $prepared.sourceRoot -ieq $source) 'PROBE_PREPARED_MODE';$planPath=Path-Bound $prepared.prefixPlan}
 $phase='PLAN'
 Within $planPath $ProbeRoot;$planRead=Read-Bounded $planPath 16384;$plan=Json-Read $planRead
 Require ($plan.sourceRoot -ieq $source -and $plan.contract.schema -ceq 'biolens-trusted-prefix-contract/2') 'PROBE_PLAN_SCOPE'
 Within (Path-Bound $plan.authority.path) $ProbeRoot;Within (Path-Bound $plan.projectionAuthority.path) $ProbeRoot;Within (Path-Bound $plan.outputLeaf) $ProbeRoot
 $driverRead=$script:Sources['standard-json-v2-supervised-driver.mjs'];$driver=[Text.Encoding]::UTF8.GetString($driverRead.Bytes,0,$driverRead.Count)
 $prefixRead=$script:Sources['standard-json-v2-prefix.py'];$prefix=[Text.Encoding]::ASCII.GetString($prefixRead.Bytes,0,$prefixRead.Count)
 if($TimerOnlyFixture){Require ($driver -ceq "// SIMULATED lifecycle probe only`nsetTimeout(()=>{},60000);`n") 'PROBE_FAKE_DRIVER'}
 $phase='LAUNCH'
 $shell=[Diagnostics.Process]::GetCurrentProcess().MainModule.FileName;$commandArgs=Quote-Command (@('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',$Supervisor)+$argsData);$psRaw=(Quote-Command @($shell))+' '+$commandArgs
 $start=[Diagnostics.ProcessStartInfo]::new();$start.FileName=$shell;$start.Arguments=$commandArgs;$start.WorkingDirectory=$source;$start.UseShellExecute=$false;$start.CreateNoWindow=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true;$start.RedirectStandardInput=$true
 foreach($key in @($start.EnvironmentVariables.Keys)){if($key -match '^(NODE_OPTIONS|NODE_PATH|PYTHON.*)$'){$start.EnvironmentVariables.Remove($key)}}
 $before=[DateTime]::UtcNow.Ticks;$before-=($before % 10);$product=[Diagnostics.Process]::new();$product.StartInfo=$start;Require ($product.Start()) 'PROBE_START';$launched=$true;[void]$product.Handle
 $outPipe=New-ProbePipe $product.StandardOutput.BaseStream;$errPipe=New-ProbePipe $product.StandardError.BaseStream
 $expected.ps=@{Pid=$product.Id;Parent=$PID;Exe=$shell;Raw=$psRaw;NotBefore=$before;NotAfter=[DateTime]::UtcNow.Ticks}
 $phase='OBSERVE'
 $seen=Observe-Process $product.Id 40000;if($seen){$owners.ps=Bind-ProcessOwner $product $seen $expected.ps}
 $nodeRounds=0;$pythonRounds=0;$nodeAt=0;$pythonAt=0;$attempt=$null;$attemptRead=$null;$readyOffset=0;$readyPhase=0;$releasedPhase=0;$faultInjected=$false
 while(-not $product.HasExited){Require ($script:Clock.ElapsedMilliseconds -lt 40000) 'PROBE_WORK_DEADLINE';Pump-ProbePipe $outPipe;Pump-ProbePipe $errPipe
  if($go -and -not $attempt -and [IO.File]::Exists((Join-Path $capture 'attempt-start.json'))){$attemptRead=Read-Bounded (Join-Path $capture 'attempt-start.json') 1024 $owners.ps
   if($null -eq $attemptRead){[Threading.Thread]::Sleep(5);continue}
   $attempt=Json-Read $attemptRead;Require ($attempt.nonce -cmatch '^[a-f0-9]{64}$') 'PROBE_NONCE';$nodeAt=$script:Clock.ElapsedMilliseconds+25
   $data=ConvertTo-Json -Depth 16 -Compress -InputObject ([ordered]@{schema='biolens-owned-prefix-driver/1';ownerPid=$product.Id;nonce=$attempt.nonce;callerPath=(Join-Path $source 'standard-json-v2-owned-caller.mjs');pythonExecutable=$PythonExe;interpreterPin=[ordered]@{bytes=$plan.contract.interpreterPin.bytes;sha256=$plan.contract.interpreterPin.sha256};prefixPath=(Join-Path $source 'standard-json-v2-prefix.py');prefixPin=[ordered]@{bytes=$plan.contract.prefixPin.bytes;sha256=$plan.contract.prefixPin.sha256};planPath=$planPath;planPin=[ordered]@{bytes=$planRead.Pin.bytes;sha256=$planRead.Pin.sha256};expectedPlanSha256=$planRead.Pin.sha256})
   $nodeRaw=(Quote-Command @($NodeExe))+' '+(Quote-Command @('--input-type=module','-e',$driver,$data));$pythonRaw='"'+$PythonExe+'" -I -B -c '+(Quote-Command @($prefix))
  }
  if($go -and $attempt -and -not $TimerOnlyFixture){$ready=Read-AdmissionReady $outPipe $readyOffset $readyPhase $attempt.nonce
   if($ready){
    $role=$(if($ready.Phase -eq 78){'node'}else{'python'});$parentRole=$(if($role -eq 'node'){'ps'}else{'node'})
    Require ($owners.ContainsKey($parentRole) -and (Marker-OwnerLive $owners[$parentRole])) 'PROBE_PARENT_HANDLE'
    $seenParent=Observe-Process $expected[$parentRole].Pid 40000;Require (Test-ProcessIdentity $seenParent $expected[$parentRole]) 'PROBE_PARENT_IDENTITY'
    $expected[$role]=@{Pid=$ready.Pid;Parent=$expected[$parentRole].Pid;Exe=$(if($role -eq 'node'){$NodeExe}else{$PythonExe});Raw=$(if($role -eq 'node'){$nodeRaw}else{$pythonRaw});NotBefore=$before;NotAfter=[DateTime]::UtcNow.Ticks}
    $seen=Observe-Process $ready.Pid 40000;$owners[$role]=Bind-Discovered $seen $expected[$role]
    $token=New-AdmissionRelease $ready.Phase $attempt.nonce;Require ($script:Clock.ElapsedMilliseconds -lt 40000) 'PROBE_WORK_DEADLINE'
    Require ((Marker-OwnerLive $owners[$role]) -and (Marker-OwnerLive $owners.ps)) 'PROBE_PARENT_HANDLE'
    # Finite TEST-OWNER fault only AFTER both actual descendant handles bind.
    # Mutate the existing fixed67byte token; no command/script/data injection.
    if($ready.Phase -eq 80 -and $AdmissionFault -ceq 'PWrongNonce'){
     Require ($owners.ContainsKey('node') -and $owners.ContainsKey('python')) 'PROBE_PARENT_HANDLE'
     $token[2]=$(if($token[2] -eq 97){98}else{97});$faultInjected=$true
    }
    $write=$product.StandardInput.BaseStream.WriteAsync($token,0,67);Require ($write.Wait([int][Math]::Max(1,40000-$script:Clock.ElapsedMilliseconds))) 'PROBE_WORK_DEADLINE';[void]$write.GetAwaiter().GetResult()
    Require ($script:Clock.ElapsedMilliseconds -lt 40000) 'PROBE_WORK_DEADLINE'
    $flush=$product.StandardInput.BaseStream.FlushAsync();Require ($flush.Wait([int][Math]::Max(1,40000-$script:Clock.ElapsedMilliseconds))) 'PROBE_WORK_DEADLINE';[void]$flush.GetAwaiter().GetResult()
    $readyOffset+=77;$readyPhase=$ready.Phase;if(-not $faultInjected){$releasedPhase=$readyPhase};if($readyPhase -eq 80){$product.StandardInput.BaseStream.Dispose()}
   }
  }
  if($TimerOnlyFixture -and $attempt -and -not $owners.node -and $nodeRounds -lt 3 -and $script:Clock.ElapsedMilliseconds -ge $nodeAt -and $owners.ps){$nodeRounds++;$seen=Observe-OneDirectChild $owners.ps $expected.ps $NodeExe;$nodeAt=$script:Clock.ElapsedMilliseconds+100
   if($seen){$expected.node=@{Pid=$seen.Pid;Parent=$product.Id;Exe=$NodeExe;Raw=$nodeRaw;NotBefore=$before;NotAfter=[DateTime]::UtcNow.Ticks};$owners.node=Bind-Discovered $seen $expected.node;$pythonAt=$script:Clock.ElapsedMilliseconds}
  }
  [Threading.Thread]::Sleep(5)
 }
 $productExit=$product.ExitCode
 if($go -and $attemptRead){Require ([IO.File]::Exists((Join-Path $capture 'attempt-start.json'))) 'PROBE_FILE_CHANGED'}
 if($go -and [IO.File]::Exists((Join-Path $capture 'attempt-start.json'))){
  $finalAttemptRead=Read-Bounded (Join-Path $capture 'attempt-start.json') 1024
  $finalAttempt=Json-Read $finalAttemptRead;Require ($finalAttempt.nonce -cmatch '^[a-f0-9]{64}$') 'PROBE_NONCE'
  if($attemptRead){Require ($finalAttemptRead.Pin.bytes -eq $attemptRead.Pin.bytes -and $finalAttemptRead.Pin.sha256 -ceq $attemptRead.Pin.sha256) 'PROBE_FILE_CHANGED'}else{$attemptRead=$finalAttemptRead;$attempt=$finalAttempt}
 }
 while(-not $outPipe.Done -or -not $errPipe.Done){Require ($script:Clock.ElapsedMilliseconds -lt 40000) 'PROBE_PIPE_DEADLINE';Pump-ProbePipe $outPipe;Pump-ProbePipe $errPipe;[Threading.Thread]::Sleep(5)}
 if(Match-Signal $outPipe 'PREPARED_ONLY'){$signal='PREPARED_ONLY'}elseif(Match-Signal $outPipe 'SUPERVISION_COMPLETE_ONLY' $readyOffset){$signal='SUPERVISION_COMPLETE_ONLY'}
}catch{$failure='PROBE_FAILED';$primaryCode=Fixed-ProbeError $_;[Console]::Error.WriteLine('PROBE_PRIMARY:'+$phase+':'+$primaryCode)}finally{
 foreach($role in @('python','node','ps')){if($owners.ContainsKey($role)){try{
   $owner=$owners[$role];if(-not $owner.Process.HasExited){$cleanupIntervened=$true;Stop-ProvenOwner $owner $expected[$role] {param($id)Observe-Process $id 55000}}
   $remaining=[int][Math]::Max(0,55000-$script:Clock.ElapsedMilliseconds);$terminal[$role]=$owner.Process.WaitForExit($remaining);if(-not $terminal[$role]){$script:IoCleanupUncertain=$true}
  }catch{$script:IoCleanupUncertain=$true;$terminal[$role]=$false}}
 }
 if($product -and -not $owners.ps){try{$terminal.ps=$product.HasExited}catch{$terminal.ps=$false};if(-not $terminal.ps){$script:IoCleanupUncertain=$true}}
 foreach($pipe in @($outPipe,$errPipe)){if($pipe){try{$pipe.Stream.Dispose()}catch{$script:IoCleanupUncertain=$true}}}
 if($product -and $launched){try{$product.StandardInput.BaseStream.Dispose()}catch{$script:IoCleanupUncertain=$true}}
}
try{
 $phase='RECEIPT_RECHECK'
 if($go -and -not $TimerOnlyFixture -and $productExit -eq 0){
  $core=Json-Read (Read-Bounded (Join-Path $capture 'terminal.json') 8192)
  Require ($core.status -ceq 'complete' -and $core.knownOwnedRemainingUncertain -is [bool] -and $core.knownOwnedRemainingUncertain -eq $false -and $core.bootstrapSourceGatePassed -is [bool] -and $core.bootstrapSourceGatePassed -eq $false) 'PROBE_DELEGATED_PROOF'
 }
 foreach($name in $script:SourceLimits.Keys){$again=Read-Bounded (Join-Path $source $name) $script:SourceLimits[$name];Require ($again.Pin.bytes -eq $script:Sources[$name].Pin.bytes -and $again.Pin.sha256 -ceq $script:Sources[$name].Pin.sha256) 'PROBE_SOURCE_CHANGED'}
 $childProof=($prepare -and $productExit -eq 0 -and $signal -ceq 'PREPARED_ONLY') -or ($TimerOnlyFixture -and $terminal.node) -or ($terminal.node -and $terminal.python -and $readyPhase -eq 80 -and $signal -ceq 'SUPERVISION_COMPLETE_ONLY')
 $safe=$terminal.ps -eq $true -and $childProof -and -not $script:IoCleanupUncertain -and $null -eq $failure
 $productReceiptErrorPair=Product-ReceiptErrorPair $errPipe
 $receipt=@{schema='biolens-generated-supervisor-probe-owner/1';productExitCode=$productExit;productSignal=$signal;launched=$launched;elapsedMs=$script:Clock.ElapsedMilliseconds;fixtureCleanupAllowed=$safe;knownHandleTerminal=$terminal;pythonEvidenceClass=$(if($terminal.python){'outer-retained-handle-observed-terminal'}else{$delegatedClass});timerOnlySourceFake=[bool]$TimerOnlyFixture;possibleMissedChildren=(-not $childProof);cleanupUncertain=$script:IoCleanupUncertain;cleanupIntervened=$cleanupIntervened;fixedErrorCode=$failure;observations=$script:Observations.ToArray();sourcePins=$pins;scientificAcceptance=$false;actualEntryGO=$false;universalDescendantAbsenceProved=$false}
 $receipt.productReceiptErrorPair=$productReceiptErrorPair;$receipt.admissionProtocol='biolens-owned-admission/1';$receipt.admittedPhase=$releasedPhase
 $receipt.admissionFault=$AdmissionFault;$receipt.admissionFaultInjected=$faultInjected;$receipt.independentlyBoundPhase=$readyPhase
 $phase='RECEIPT_WRITE'
 Require ($script:Clock.ElapsedMilliseconds -lt 60000) 'PROBE_RECEIPT_DEADLINE';$json=ConvertTo-Json -InputObject $receipt -Depth 12 -Compress;Require ($json.Length -le 16384) 'PROBE_RECEIPT_TEXT';$bytes=[Text.Encoding]::UTF8.GetBytes($json);Require ($bytes.Length -le 16384) 'PROBE_RECEIPT_CAP';$stream=$null
 try{$stream=[IO.FileStream]::new($ReceiptPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)}finally{if($stream){$stream.Dispose()}}
 if($safe -and $productExit -eq 0 -and -not $cleanupIntervened){[Console]::WriteLine('GENERATED_PROBE_COMPLETE');exit 0};[Console]::WriteLine('GENERATED_PROBE_FAILED_RETAIN_FIXTURE');exit 1
}catch{$receiptCode=Fixed-ProbeError $_;[Console]::Error.WriteLine('PROBE_RECEIPT:'+$phase+':'+$receiptCode);exit 1}finally{
 foreach($owner in $owners.Values){try{$owner.Process.Dispose()}catch{}}
 if($product -and -not $owners.ps){try{$product.Dispose()}catch{}}
}
