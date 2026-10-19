param(
 [Parameter(Mandatory=$true)][ValidateSet('PrepareOnly','Prepared','ProbeComplete','ProbeTimeout')][string]$Mode,
 [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-f]{40}$')][string]$RuntimeCommit,
 [Parameter(Mandatory=$true)][string]$Repository,
 [Parameter(Mandatory=$true)][string]$NodeExe,
 [Parameter(Mandatory=$true)][string]$GitExe,
 [Parameter(Mandatory=$true)][string]$SourcePinsJson,
 [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-f]{64}$')][string]$SupervisorSha256,
 [string]$ExpectedPlanSha256
)
$ErrorActionPreference='Stop'
$Capture='D:\BioLens-Verification-Archive\technical-crosswalk-supervision-v4'
$Inner='D:\BioLens-Verification-Archive\technical-crosswalk-acquisition-v1'
$Relative=@('problems/v4/ancestry-mixture/acquire-technical-crosswalk.mjs','problems/v4/ancestry-mixture/inspect-technical-crosswalk.mjs','problems/v4/ancestry-mixture/run-technical-crosswalk-acquisition.mjs')
$Utf8=New-Object System.Text.UTF8Encoding($false,$true)
$Attempts=New-Object System.Collections.Generic.List[object]
$AttemptedBytes=0L
function Hash-Bytes([byte[]]$Bytes){$hash=[Security.Cryptography.SHA256]::Create();try{([BitConverter]::ToString($hash.ComputeHash($Bytes))).Replace('-','').ToLowerInvariant()}finally{$hash.Dispose()}}
function Read-Bounded([string]$Path,[int]$Cap){$item=Get-Item -LiteralPath $Path -Force;if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Nonregular/linked input file rejected'};$stream=[IO.File]::OpenRead($Path);try{$buffer=New-Object byte[] ($Cap+1);$length=0;while($length -lt $buffer.Length){$n=$stream.Read($buffer,$length,$buffer.Length-$length);if($n -eq 0){break};$length+=$n};if($length -gt $Cap){throw 'Local file exceeds fixed cap'};$result=New-Object byte[] $length;[Array]::Copy($buffer,$result,$length);return ,$result}finally{$stream.Dispose()}}
function Assert-CanonicalDirectory([string]$Path){$item=Get-Item -LiteralPath $Path -Force;if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Linked/non-directory ancestor rejected'};if([IO.Path]::GetFullPath($item.FullName).TrimEnd('\') -ine [IO.Path]::GetFullPath($Path).TrimEnd('\')){throw 'Noncanonical directory'}}
function Assert-SourceTree(){foreach($relative in @('source','source/problems','source/problems/v4','source/problems/v4/ancestry-mixture')){Assert-CanonicalDirectory (Join-Path $Capture $relative)}}
function Write-Artifact([string]$Name,[byte[]]$Bytes,[int]$Cap=131072,[int]$Reserve=32768){if($Name -match '[/\\]' -or $Bytes.Length -gt $Cap -or $script:AttemptedBytes+$Bytes.Length -gt (1048576-$Reserve)){throw 'Supervision artifact bound failed'};$script:AttemptedBytes+=$Bytes.Length;$attempt=[pscustomobject]@{name=$Name;requestedBytes=$Bytes.Length;completed=$false};$script:Attempts.Add($attempt);$stream=New-Object IO.FileStream((Join-Path $Capture $Name),[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::Read);try{$stream.Write($Bytes,0,$Bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()};$attempt.completed=$true}
function Json-Bytes($Value){return ,$Utf8.GetBytes(($Value|ConvertTo-Json -Depth 12 -Compress)+"`n")}
function Node-Identity([string]$Path){$item=Get-Item -LiteralPath $Path -Force;if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Extension -ine '.exe' -or $item.FullName -ine [IO.Path]::GetFullPath($Path)){throw 'Node executable identity rejected'};[pscustomobject]@{path=$item.FullName;bytes=$item.Length;lastWriteUtc=$item.LastWriteTimeUtc.ToString('o');version=[Diagnostics.FileVersionInfo]::GetVersionInfo($item.FullName).FileVersion;binaryHashPerformed=$false}}
function Assert-Pins($Pins){if(@($Pins).Count -ne 3){throw 'Exactly three source pins required'};foreach($relative in $Relative){$found=@($Pins|Where-Object {$_.path -ceq $relative});if($found.Count -ne 1 -or $found[0].sha256 -cnotmatch '^[0-9a-f]{64}$' -or $found[0].bytes -lt 1 -or $found[0].bytes -gt 65536 -or [double]$found[0].bytes -ne [long]$found[0].bytes){throw 'Invalid exact source pin'}}}
function Read-SourcePinsJson([string]$Json){if($Json.Length -gt 8192){throw 'Pin JSON cap failed'};if(-not $Json.TrimStart().StartsWith('[')){throw 'Source pins must be a flat JSON array'};$value=ConvertFrom-Json -InputObject $Json;Assert-Pins $value;foreach($pin in $value){[pscustomobject]@{path=$pin.path;sha256=$pin.sha256;bytes=$pin.bytes}}}
function Canonical-OwnedPath([string]$Path){if($Path -match '["\r\n\x00]' -or -not [IO.Path]::IsPathRooted($Path)){throw 'Unsafe/nonabsolute owned launch path'};return [IO.Path]::GetFullPath($Path).Replace('/','\')}
function Assert-ObservedLaunch($Record,[string]$Executable,[string]$Arguments){
 $expected=@(('"'+$Executable+'" '+$Arguments),($Executable+' '+$Arguments))
 $parentMatches=$Record.ParentProcessId -eq $PID;$exeMatches=$Record.ExecutablePath -ieq $Executable;$commandMatches=$Record.CommandLine -cin $expected
 if(-not ($parentMatches -and $exeMatches -and $commandMatches)){
  $observedExe=[string]$Record.ExecutablePath;$expectedExe=$Executable;if($observedExe.Length -gt 512){$observedExe=$observedExe.Substring(0,512)};if($expectedExe.Length -gt 512){$expectedExe=$expectedExe.Substring(0,512)}
  $commandHash=Hash-Bytes ($Utf8.GetBytes([string]$Record.CommandLine));$expectedHash=Hash-Bytes ($Utf8.GetBytes($expected[0]))
  throw ('Child parent/exe/command identity mismatch; parentMatches='+$parentMatches+'; exeMatches='+$exeMatches+'; commandMatches='+$commandMatches+'; expectedExe='+$expectedExe+'; observedExe='+$observedExe+'; observedCommandSha256='+$commandHash+'; quotedExpectedCommandSha256='+$expectedHash)
 }
}
function Assert-ZipEntries($Entries){$files=@();$names=@{};$total=0L;foreach($entry in $Entries){$name=$entry.FullName;if($names.ContainsKey($name.ToLowerInvariant())){throw 'Duplicate ZIP entry'};$names[$name.ToLowerInvariant()]=$true;if($name.Contains('\') -or $name.StartsWith('/') -or $name -match '(^|/)\.\.(/|$)' -or $name.Contains(':')){throw 'ZIP traversal rejected'};$mode=($entry.ExternalAttributes -shr 16) -band 61440;if($name.EndsWith('/')){if(-not @($Relative|Where-Object {$_.StartsWith($name,[StringComparison]::Ordinal)}).Count -or $entry.Length -ne 0 -or $mode -notin @(0,16384)){throw 'Unexpected ZIP directory'};continue};if($name -cnotin $Relative -or $mode -notin @(0,32768) -or $entry.Length -lt 1 -or $entry.Length -gt 65536){throw 'Extra/nonregular/oversize ZIP file'};$files+=,$entry;$total+=$entry.Length};if($files.Count -ne 3 -or $total -gt 196608){throw 'ZIP file census/expanded bound failed'};return ,$files}
function Observe-Child($Process,[string]$Executable,[string]$Arguments){
 $Process.Refresh();$start=$null;$startFailure=$null
 try{$start=$Process.StartTime.ToUniversalTime().ToString('o')}catch{$startFailure=$_.Exception.Message}
 $record=$null;$cimFailure=$null
 try{$record=Get-CimInstance Win32_Process -Filter "ProcessId = $($Process.Id)" -OperationTimeoutSec 2}catch{$cimFailure=$_.Exception.Message}
 if($Process.HasExited -and (-not $record -or $startFailure -or $cimFailure)){return [pscustomobject]@{pid=$Process.Id;startUtc=$start;creation=$null;parent=$null;exe=$null;command=$null;alreadyTerminal=$true;identityObserved=$false;exitCode=$Process.ExitCode;startFailure=$startFailure;cimFailure=$cimFailure}}
 if($startFailure -or $cimFailure -or -not $record){throw ('Live child identity unavailable: '+$startFailure+' '+$cimFailure)}
 Assert-ObservedLaunch $record $Executable $Arguments
 [pscustomobject]@{pid=$Process.Id;startUtc=$start;creation=$record.CreationDate.ToUniversalTime().ToString('o');parent=$record.ParentProcessId;exe=$record.ExecutablePath;command=$record.CommandLine;identityObserved=$true}
}
function Failure-Bytes($Original,$Owned,$AttemptList,[long]$Bytes){
 $message=[string]$Original.Exception.Message
 do{$value=@{status='FAILED';error=$message;errorType=$Original.Exception.GetType().FullName;errorId=$Original.FullyQualifiedErrorId;attemptedBytes=$Bytes;attempts=$AttemptList.ToArray();child=$Owned;scientificAcceptance=$false;physicalIOCancellationCertified=$false};$encoded=Json-Bytes $value;if($encoded.Length -le 32768){return ,$encoded};$message=$message.Substring(0,[int]($message.Length/2))}while($message.Length)
 throw 'Failure diagnostic exceeds fixed reserved cap'
}
function Failure-Stderr($Original,$Marker){$text='Original failure: '+$Original.Exception.Message+'; failure-marker error: '+$Marker.Exception.Message;if($text.Length -gt 1024){$text=$text.Substring(0,1024)};return $text}
function Close-OwnedResources($Resources){$failures=New-Object 'System.Collections.Generic.List[string]';foreach($resource in $Resources){if($null -ne $resource){try{$resource.Dispose()}catch{$message=[string]$_.Exception.Message;if($message.Length -gt 512){$message=$message.Substring(0,512)};$failures.Add($message)}}};return ,$failures.ToArray()}
function Apply-DisposalFailures($Result,$Failures){if($Failures.Count -and $Result){$Result.cleanupUncertain=$true;$message=$Result.cleanupFailure+'; disposal: '+($Failures -join '; ');if($message.Length -gt 4096){$message=$message.Substring(0,4096)};$Result.cleanupFailure=$message;if(-not $Result.failure){$Result.failure='Owned resource disposal failed';$Result.failureStage='dispose'}}}
function Assert-SameChild($Before,$After){foreach($key in @('pid','startUtc','creation','parent','exe','command')){if($Before.$key -cne $After.$key){throw 'Child identity changed; refusing kill'}}}
function Set-OwnedEnvironment($Info){
 # Child-only changes. Never log inherited values, credentials or user settings.
 foreach($key in @('NODE_OPTIONS','NODE_PATH','NODE_TLS_REJECT_UNAUTHORIZED','NODE_EXTRA_CA_CERTS','NODE_USE_ENV_PROXY','SSL_CERT_FILE','SSL_CERT_DIR')){$Info.EnvironmentVariables.Remove($key)}
}
function Stop-ProvenChild($Process,$Identity,[string]$Executable,[string]$Arguments){
 if($Process.HasExited){return}
 if(-not $Identity -or $Identity.alreadyTerminal){throw 'Initial child identity unavailable; refusing unproven kill'}
 $current=Observe-Child $Process $Executable $Arguments
 if($current.alreadyTerminal -and $Process.HasExited){return}
 Assert-SameChild $Identity $current
 $Process.Kill()
 if(-not $Process.WaitForExit(3000)){throw 'Owned child cleanup uncertain'}
}
function Resolve-OwnedCleanup($Process,$Identity,[string]$Executable,[string]$Arguments,$OwnedPid){
 $uncertain=$true;$failure=$null;$exit=$null
 try{if($OwnedPid){Stop-ProvenChild $Process $Identity $Executable $Arguments;if($Process.HasExited){$exit=$Process.ExitCode;$uncertain=$false};if(@(Get-CimInstance Win32_Process -Filter "ParentProcessId = $OwnedPid" -OperationTimeoutSec 2).Count){$uncertain=$true;$failure='Unexpected descendants remain; no broad kill performed'}}else{$uncertain=$false}}catch{$uncertain=$true;$failure=$_.Exception.Message}
 return [pscustomobject]@{exitCode=$exit;cleanupUncertain=$uncertain;cleanupFailure=$failure}
}
function Assert-PreparedInventory(){
 $expected=@('prepare-stderr.log','snapshot.zip','prepared-plan.json')+@($Relative|ForEach-Object {'source/'+$_})
 foreach($kind in @('complete','timeout')){
  $names=@("PROBE-$kind-START.json","PROBE-$kind-RESULT.json","PROBE-$kind-stdout.log","PROBE-$kind-stderr.log")
  $present=@($names|Where-Object {Test-Path -LiteralPath (Join-Path $Capture $_)})
  if($present.Count -and $present.Count -ne 4){throw 'Incomplete prior probe; retain evidence and stop'}
  if($present.Count){$receipt=$Utf8.GetString((Read-Bounded (Join-Path $Capture $names[1]) 32768))|ConvertFrom-Json;if($receipt.status -cne 'PROBE_ONLY' -or $receipt.kind -cne $kind -or $receipt.passed -ne $true -or $receipt.acquisitionAuthority -ne $false -or $receipt.planSha256 -cne $ExpectedPlanSha256){throw 'Prior probe is not a passed ownership-only receipt'};foreach($stream in @('stdout','stderr')){$raw=Read-Bounded (Join-Path $Capture "PROBE-$kind-$stream.log") 65536;if($raw.Length -ne $receipt.$stream.bytes -or (Hash-Bytes $raw) -cne $receipt.$stream.sha256){throw 'Prior probe log changed'}};$expected+=$names}
 }
 $directories=@('source','source/problems','source/problems/v4','source/problems/v4/ancestry-mixture')
 $pending=New-Object System.Collections.Generic.Stack[string];$pending.Push($Capture);$found=@();$total=0L;$rootPrefix=$Capture+'\'
 while($pending.Count){$directory=$pending.Pop();Assert-CanonicalDirectory $directory;foreach($item in (Get-ChildItem -LiteralPath $directory -Force)){
  if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Linked prepared inventory entry rejected'}
  if(-not $item.FullName.StartsWith($rootPrefix,[StringComparison]::OrdinalIgnoreCase)){throw 'Prepared inventory escaped capture'}
  $relative=$item.FullName.Substring($rootPrefix.Length).Replace('\','/')
  if($item.PSIsContainer){if($relative -cnotin $directories){throw 'Extra prepared directory'};$pending.Push($item.FullName)}else{
   if($relative -cnotin $expected){throw 'Extra prepared file'}
   $cap=65536;if($relative -eq 'snapshot.zip'){$cap=262144};if($relative -like 'PROBE-*.json'){$cap=32768}
   $bytes=Read-Bounded $item.FullName $cap;$total+=$bytes.Length;if($total -gt 1015808){throw 'Actual prepared inventory exceeds reserved outer budget'};$found+=$relative
  }
 }}
 if($found.Count -ne $expected.Count -or @(Compare-Object $expected $found -CaseSensitive).Count){throw 'Prepared inventory incomplete'}
 return $total
}
function Verify-Inner($Pins){
 Assert-CanonicalDirectory $Inner;$files=@(Get-ChildItem -LiteralPath $Inner -Force);$allowed=@('INCOMPLETE.json','source-pins.json','github-ref.json','sequence.index.tsv','UNREVIEWED-proposal.json','COMPLETED.json');if($files.Count -ne $allowed.Count){throw 'Inner artifact census failed'};$total=0L;$observed=@{}
 $caps=@{'INCOMPLETE.json'=8192;'source-pins.json'=16384;'github-ref.json'=65536;'sequence.index.tsv'=1048576;'UNREVIEWED-proposal.json'=65536;'COMPLETED.json'=32768}
 foreach($item in $files){if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Name -cnotin $allowed){throw 'Inner artifact type/name failed'};$bytes=Read-Bounded $item.FullName $caps[$item.Name];$total+=$bytes.Length;if($total -gt 4194304){throw 'Inner actual aggregate cap failed'};$observed[$item.Name]=[pscustomobject]@{bytes=$bytes.Length;sha256=(Hash-Bytes $bytes)};if($item.Name -eq 'source-pins.json'){$source= $Utf8.GetString($bytes)|ConvertFrom-Json};if($item.Name -eq 'COMPLETED.json'){$complete=$Utf8.GetString($bytes)|ConvertFrom-Json};if($item.Name -eq 'UNREVIEWED-proposal.json'){$proposal=$Utf8.GetString($bytes)|ConvertFrom-Json};if($item.Name -eq 'github-ref.json'){$ref=$Utf8.GetString($bytes)|ConvertFrom-Json};if($item.Name -eq 'sequence.index.tsv'){$header=($Utf8.GetString($bytes).Split("`n")[0].TrimEnd("`r")).Split("`t")}}
 if($complete.status -cne 'COMPLETED_UNREVIEWED' -or $complete.scientificAcceptance -ne $false -or $proposal.evidenceMode -cne 'UNREVIEWED' -or @($source).Count -ne 2){throw 'Inner status/source authority failed'}
 $artifactNames=@('INCOMPLETE.json','source-pins.json','github-ref.json','sequence.index.tsv','UNREVIEWED-proposal.json')
 if(@($complete.artifacts).Count -ne 5 -or @($complete.artifacts|Group-Object name|Where-Object Count -ne 1).Count -or @(Compare-Object $artifactNames @($complete.artifacts|ForEach-Object {$_.name}) -CaseSensitive).Count){throw 'Inner manifest must cover exact five distinct artifacts'}
 $covered=0L;foreach($artifact in $complete.artifacts){$value=$observed[$artifact.name];if(-not $value -or $value.bytes -ne $artifact.bytes -or $value.sha256 -cne $artifact.sha256){throw 'Inner artifact digest mismatch'};$covered+=$value.bytes}
 if($complete.requests -ne 2 -or $complete.totalRaw -ne ($observed['github-ref.json'].bytes+$observed['sequence.index.tsv'].bytes) -or $complete.attemptedBytes -ne $covered -or $complete.committedBytes -ne $covered -or $complete.networkDeadlineMs -ne 20000 -or $complete.networkBodiesCompletedWithinDeadline -ne $true -or $complete.localIOBound -ne $false -or $complete.cancellationCompletionCertified -ne $false){throw 'Inner read/write/deadline accounting mismatch'}
 if($ref.ref -cne 'refs/heads/master' -or $ref.object.type -cne 'commit' -or $ref.object.sha -cnotmatch '^[a-f0-9]{40}$'){throw 'Retained immutable ref malformed'}
 $expectedUrl='https://raw.githubusercontent.com/igsr/1000Genomes_data_indexes/'+$ref.object.sha+'/data_collections/simons_diversity_data/simons_diversity_wgs.sequence.index'
 if($proposal.status -cne 'UNREVIEWED_PIN_HEADER_PROPOSAL' -or $proposal.repository -cne 'igsr/1000Genomes_data_indexes' -or $proposal.path -cne 'data_collections/simons_diversity_data/simons_diversity_wgs.sequence.index' -or $proposal.commit -cne $ref.object.sha -or $proposal.url -cne $expectedUrl -or $proposal.byteLength -ne $observed['sequence.index.tsv'].bytes -or $proposal.sha256 -cne $observed['sequence.index.tsv'].sha256 -or (($proposal.header|ConvertTo-Json -Compress) -cne ($header|ConvertTo-Json -Compress)) -or $proposal.ref.url -cne 'https://api.github.com/repos/igsr/1000Genomes_data_indexes/git/ref/heads/master' -or $proposal.ref.bytes -ne $observed['github-ref.json'].bytes -or $proposal.ref.sha256 -cne $observed['github-ref.json'].sha256){throw 'Index/ref/header proposal binding mismatch'}
 foreach($pin in @($Pins|Where-Object {$_.path -cne $Relative[2]})){$path=Join-Path (Join-Path $Capture 'source') $pin.path;$matching=@($source|Where-Object {([Uri]$_.url).LocalPath -ieq $path});if($matching.Count -ne 1 -or $matching[0].bytes -ne $pin.bytes -or $matching[0].sha256 -cne $pin.sha256){throw 'Executed archived module/inner source pin mismatch'}}
 return @{bytes=$total;files=$observed;status='UNREVIEWED_ONLY'}
}
function Run-Owned([string]$Executable,[string]$Arguments,[string]$WorkingDirectory,[int]$Seconds,[int]$StdoutCap=65536){
 $Executable=Canonical-OwnedPath $Executable;$WorkingDirectory=Canonical-OwnedPath $WorkingDirectory
 $info=New-Object Diagnostics.ProcessStartInfo;$info.FileName=$Executable;$info.Arguments=$Arguments;$info.WorkingDirectory=$WorkingDirectory;$info.UseShellExecute=$false;$info.CreateNoWindow=$true;$info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true
 Set-OwnedEnvironment $info
 $process=New-Object Diagnostics.Process;$process.StartInfo=$info;$watch=[Diagnostics.Stopwatch]::StartNew();$reason=$null;$identity=$null;$ownedPid=$null;$stage='start';$result=$null
 $buffers=@((New-Object byte[] 4096),(New-Object byte[] 4096));$streams=@();$tasks=@();$closed=@($false,$false);$logs=@((New-Object IO.MemoryStream),(New-Object IO.MemoryStream))
 try{
  if(-not $process.Start()){throw 'Owned process failed to start'}
  $ownedPid=$process.Id
  $stage='drain-setup'
  $streams=@($process.StandardOutput.BaseStream,$process.StandardError.BaseStream);$tasks=@($streams[0].ReadAsync($buffers[0],0,4096),$streams[1].ReadAsync($buffers[1],0,4096))
  $stage='identity';$identity=Observe-Child $process $Executable $Arguments;$stage='drain'
  while(-not $process.HasExited -or -not ($closed[0] -and $closed[1])){
   for($i=0;$i -lt 2;$i++){if(-not $closed[$i] -and $tasks[$i].IsCompleted){$n=$tasks[$i].GetAwaiter().GetResult();if($n -eq 0){$closed[$i]=$true}else{$cap=65536;if($i -eq 0){$cap=$StdoutCap};if($logs[$i].Length+$n -gt $cap){$reason='Bounded output overflow';break};$logs[$i].Write($buffers[$i],0,$n);$tasks[$i]=$streams[$i].ReadAsync($buffers[$i],0,4096)}}}
   if($reason -or $watch.Elapsed.TotalSeconds -ge $Seconds){if(-not $reason){$reason='Owned outer deadline exceeded'};Stop-ProvenChild $process $identity $Executable $Arguments;break}
   Start-Sleep -Milliseconds 20
  }
  if(@(Get-CimInstance Win32_Process -Filter "ParentProcessId = $($process.Id)" -OperationTimeoutSec 2).Count){throw 'Unexpected child descendants; cleanup uncertain'}
  $result=[pscustomobject]@{exitCode=$process.ExitCode;failure=$reason;failureStage=$stage;identity=$identity;observedPid=$ownedPid;elapsedMs=$watch.ElapsedMilliseconds;stdout=$logs[0].ToArray();stderr=$logs[1].ToArray();cleanupUncertain=$false;cleanupFailure=$null;physicalIOCancellationCertified=$false}
 }catch{
  $failure=$_.Exception.Message;$cleanup=Resolve-OwnedCleanup $process $identity $Executable $Arguments $ownedPid
  $result=[pscustomobject]@{exitCode=$cleanup.exitCode;failure=$failure;failureStage=$stage;identity=$identity;observedPid=$ownedPid;elapsedMs=$watch.ElapsedMilliseconds;stdout=$logs[0].ToArray();stderr=$logs[1].ToArray();cleanupUncertain=$cleanup.cleanupUncertain;cleanupFailure=$cleanup.cleanupFailure;physicalIOCancellationCertified=$false}
 }finally{$disposeFailures=Close-OwnedResources (@($streams)+@($logs)+@($process));Apply-DisposalFailures $result $disposeFailures}
 return $result
}

# Explicit mode selection is mandatory. No function above launches a process.
$captureOwned=$false
try{
 [object[]]$pins=@(Read-SourcePinsJson $SourcePinsJson)
 foreach($path in @($Repository,$NodeExe,$GitExe,$PSCommandPath)){if($path -match '["\r\n\x00]' -or -not [IO.Path]::IsPathRooted($path)){throw 'Unsafe/nonabsolute path'}}
 if((Hash-Bytes (Read-Bounded $PSCommandPath 65536)) -cne $SupervisorSha256){throw 'Supervisor pin mismatch'}
 Assert-CanonicalDirectory 'D:\';Assert-CanonicalDirectory 'D:\BioLens-Verification-Archive'
 $node=Node-Identity $NodeExe
 if($Mode -eq 'PrepareOnly'){
  if(Test-Path -LiteralPath $Capture){throw 'Capture already exists'};[IO.Directory]::CreateDirectory($Capture)|Out-Null;$captureOwned=$true
  $archiveArguments='archive --format=zip '+$RuntimeCommit+' -- '+(($Relative|ForEach-Object {'"'+$_+'"'}) -join ' ')
  # Stream archive stdout into bounded memory, not an unbounded git output file.
  $git=Run-Owned $GitExe $archiveArguments $Repository 30 262144;$script:OwnedResult=$git;Write-Artifact 'prepare-stderr.log' $git.stderr 65536
  $zipBytes=$git.stdout;Write-Artifact 'snapshot.zip' $zipBytes 262144;if($git.failure -or $git.exitCode -ne 0){throw 'Frozen git archive failed'}
  Add-Type -AssemblyName System.IO.Compression
  $memory=New-Object IO.MemoryStream(,$zipBytes);$archive=New-Object IO.Compression.ZipArchive($memory,[IO.Compression.ZipArchiveMode]::Read)
  try{$entries=Assert-ZipEntries @($archive.Entries);foreach($entry in $entries){$pin=$pins|Where-Object {$_.path -ceq $entry.FullName};$entryStream=$entry.Open();try{$buffer=New-Object byte[] 65537;$length=0;while($length -lt $buffer.Length){$n=$entryStream.Read($buffer,$length,$buffer.Length-$length);if($n -eq 0){break};$length+=$n};if($length -ne $pin.bytes -or $length -gt 65536){throw 'Expanded source length mismatch'};$bytes=New-Object byte[] $length;[Array]::Copy($buffer,$bytes,$length);if((Hash-Bytes $bytes) -cne $pin.sha256){throw 'Expanded source SHA mismatch'};$AttemptedBytes+=$length;if($AttemptedBytes -gt 1015808){throw 'Outer cap failed'};$target=Join-Path (Join-Path $Capture 'source') $entry.FullName;[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))|Out-Null;$stream=New-Object IO.FileStream($target,[IO.FileMode]::CreateNew);try{$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()}}finally{$entryStream.Dispose()}}}finally{$archive.Dispose();$memory.Dispose()}
  $plan=[pscustomobject]@{status='PREPARED_NO_NETWORK';commit=$RuntimeCommit;sourcePins=[object[]]$pins;supervisorSha256=$SupervisorSha256;node=$node;archiveSha256=(Hash-Bytes $zipBytes);attemptedPrepareBytes=$AttemptedBytes;innerCap=4194304;outerCap=1048576;combinedCap=5242880;nodeBinaryReadBudget=0;physicalIOCancellationCertified=$false}
  Write-Artifact 'prepared-plan.json' (Json-Bytes $plan) 65536
  Write-Output ('PREPARED planSHA256='+(Hash-Bytes (Read-Bounded (Join-Path $Capture 'prepared-plan.json') 65536)))
 }else{
  if($ExpectedPlanSha256 -cnotmatch '^[0-9a-f]{64}$'){throw 'Prepared mode requires exact plan SHA'};Assert-CanonicalDirectory $Capture;$captureOwned=$true
  foreach($name in @('GO.json','FAILED.json','RESULT.json')){if(Test-Path -LiteralPath (Join-Path $Capture $name)){throw 'Prepared attempt already used/failed'}}
  $planBytes=Read-Bounded (Join-Path $Capture 'prepared-plan.json') 65536;if((Hash-Bytes $planBytes) -cne $ExpectedPlanSha256){throw 'Prepared plan pin mismatch'};$plan=$Utf8.GetString($planBytes)|ConvertFrom-Json
  if($plan.commit -cne $RuntimeCommit -or $plan.supervisorSha256 -cne $SupervisorSha256 -or (($plan.node|ConvertTo-Json -Compress) -cne ($node|ConvertTo-Json -Compress))){throw 'Prepared runtime identity mismatch'}
  Assert-Pins @($plan.sourcePins);foreach($pin in $pins){$old=$plan.sourcePins|Where-Object {$_.path -ceq $pin.path};if($old.sha256 -cne $pin.sha256 -or $old.bytes -ne $pin.bytes){throw 'Root/source plan pin mismatch'}}
  if($plan.status -cne 'PREPARED_NO_NETWORK' -or $plan.innerCap -ne 4194304 -or $plan.outerCap -ne 1048576 -or $plan.combinedCap -ne 5242880 -or $plan.nodeBinaryReadBudget -ne 0){throw 'Prepared fixed contract changed'}
  $AttemptedBytes=Assert-PreparedInventory
  Assert-SourceTree
  $archiveBytes=Read-Bounded (Join-Path $Capture 'snapshot.zip') 262144
  if((Hash-Bytes $archiveBytes) -cne $plan.archiveSha256){throw 'Archive changed'}
  $prepareBytes=$archiveBytes.Length+(Read-Bounded (Join-Path $Capture 'prepare-stderr.log') 65536).Length+($pins|Measure-Object -Property bytes -Sum).Sum
  if($plan.attemptedPrepareBytes -ne $prepareBytes){throw 'Prepared write accounting differs from actual exact inventory'}
  foreach($pin in $pins){$path=Join-Path (Join-Path $Capture 'source') $pin.path;Assert-CanonicalDirectory ([IO.Path]::GetDirectoryName($path));$item=Get-Item -LiteralPath $path -Force;if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Source symlink rejected'};$bytes=Read-Bounded $path 65536;if($bytes.Length -ne $pin.bytes -or (Hash-Bytes $bytes) -cne $pin.sha256){throw 'Prepared source changed'}}
  if(Test-Path -LiteralPath $Inner){throw 'Inner capture is not fresh'}
  if($Mode -ne 'Prepared'){
   $kind='complete';$flag='--ownership-probe-complete';$seconds=3;if($Mode -eq 'ProbeTimeout'){$kind='timeout';$flag='--ownership-probe-timeout';$seconds=2}
   foreach($name in @("PROBE-$kind-START.json","PROBE-$kind-RESULT.json","PROBE-$kind-stdout.log","PROBE-$kind-stderr.log")){if(Test-Path -LiteralPath (Join-Path $Capture $name)){throw 'Probe already attempted; never retry or overwrite'}}
   Write-Artifact "PROBE-$kind-START.json" (Json-Bytes @{status='PROBE_ONLY';kind=$kind;acquisitionAuthority=$false;planSha256=$ExpectedPlanSha256}) 8192
   $caller=Join-Path (Join-Path $Capture 'source') $Relative[2]
   $result=Run-Owned $NodeExe ('"'+$caller+'" '+$flag) (Join-Path $Capture 'source') $seconds;$script:OwnedResult=$result
   Write-Artifact "PROBE-$kind-stdout.log" $result.stdout 65536;Write-Artifact "PROBE-$kind-stderr.log" $result.stderr 65536
   $passed=-not $result.cleanupUncertain
   if($kind -eq 'complete'){$passed=$passed -and -not $result.failure -and $result.exitCode -eq 0;try{$message=$Utf8.GetString($result.stdout)|ConvertFrom-Json;$passed=$passed -and $message.status -ceq 'PROBE_ONLY' -and $message.kind -ceq 'complete' -and $message.acquisitionInvoked -eq $false}catch{$passed=$false}}
   else{$passed=$passed -and $result.failure -ceq 'Owned outer deadline exceeded' -and $null -ne $result.exitCode -and $result.exitCode -ne 0}
   if(Test-Path -LiteralPath $Inner){$passed=$false}
   Assert-SourceTree
   foreach($pin in $pins){$bytes=Read-Bounded (Join-Path (Join-Path $Capture 'source') $pin.path) 65536;if($bytes.Length -ne $pin.bytes -or (Hash-Bytes $bytes) -cne $pin.sha256){$passed=$false}}
   if((Hash-Bytes (Read-Bounded (Join-Path $Capture 'snapshot.zip') 262144)) -cne $plan.archiveSha256 -or (Hash-Bytes (Read-Bounded $PSCommandPath 65536)) -cne $SupervisorSha256 -or (($node|ConvertTo-Json -Compress) -cne ((Node-Identity $NodeExe)|ConvertTo-Json -Compress))){$passed=$false}
   Write-Artifact "PROBE-$kind-RESULT.json" (Json-Bytes @{status='PROBE_ONLY';kind=$kind;passed=[bool]$passed;planSha256=$ExpectedPlanSha256;acquisitionAuthority=$false;exitCode=$result.exitCode;failure=$result.failure;identity=$result.identity;elapsedMs=$result.elapsedMs;cleanupUncertain=$result.cleanupUncertain;cleanupFailure=$result.cleanupFailure;stdout=@{bytes=$result.stdout.Length;sha256=(Hash-Bytes $result.stdout)};stderr=@{bytes=$result.stderr.Length;sha256=(Hash-Bytes $result.stderr)};physicalIOCancellationCertified=$false}) 32768
   if(-not $passed){throw 'Ownership-only probe failed; retain receipts, no acquisition authority'}
   Write-Output ('PROBE_ONLY '+$kind+' terminal; no acquisition started')
   return
  }
  foreach($kind in @('complete','timeout')){if(-not (Test-Path -LiteralPath (Join-Path $Capture "PROBE-$kind-RESULT.json"))){throw 'Both passed ownership-only probes are required before acquisition GO'}}
  Write-Artifact 'GO.json' (Json-Bytes @{status='EXPLICIT_GO_UNREVIEWED';planSha256=$ExpectedPlanSha256}) 8192
  $caller=Join-Path (Join-Path $Capture 'source') $Relative[2];$result=Run-Owned $NodeExe ('"'+$caller+'" --metadata-root-go') (Join-Path $Capture 'source') 30;$script:OwnedResult=$result
  Write-Artifact 'child-stdout.log' $result.stdout 65536;Write-Artifact 'child-stderr.log' $result.stderr 65536
  Assert-SourceTree
  foreach($pin in $pins){$bytes=Read-Bounded (Join-Path (Join-Path $Capture 'source') $pin.path) 65536;if($bytes.Length -ne $pin.bytes -or (Hash-Bytes $bytes) -cne $pin.sha256){throw 'Post-run source changed'}}
  if((Hash-Bytes (Read-Bounded (Join-Path $Capture 'snapshot.zip') 262144)) -cne $plan.archiveSha256 -or (Hash-Bytes (Read-Bounded $PSCommandPath 65536)) -cne $SupervisorSha256 -or (($node|ConvertTo-Json -Compress) -cne ((Node-Identity $NodeExe)|ConvertTo-Json -Compress))){throw 'Post-run executable/supervisor/archive identity changed'}
  if($result.failure -or $result.exitCode -ne 0){throw ('Owned child failed: '+$result.failure)}
  $innerReceipt=Verify-Inner $pins
  Write-Artifact 'RESULT.json' (Json-Bytes @{status='CHILD_TERMINAL_UNREVIEWED';exitCode=$result.exitCode;identity=$result.identity;elapsedMs=$result.elapsedMs;attemptedBytes=$AttemptedBytes;inner=$innerReceipt;scientificAcceptance=$false;physicalIOCancellationCertified=$false}) 32768
  Write-Output 'CHILD_TERMINAL_UNREVIEWED: separate root pin/header/inspection GO required'
 }
}catch{
 $originalError=$_
 if($captureOwned){try{$owned=$script:OwnedResult;if($owned){$owned=$owned|Select-Object exitCode,failure,failureStage,identity,observedPid,elapsedMs,cleanupUncertain,cleanupFailure};$failure=Failure-Bytes $originalError $owned $Attempts $AttemptedBytes;Write-Artifact 'FAILED.json' $failure 32768 0}catch{$markerError=$_;$diagnostic=Failure-Stderr $originalError $markerError;[Console]::Error.WriteLine($diagnostic)}}
 throw $originalError
}
