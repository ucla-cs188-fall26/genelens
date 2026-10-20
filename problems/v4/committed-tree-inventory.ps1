# Function declarations only. No process, filesystem or capture IO on import.
function ConvertFrom-CommittedTreeBytes([byte[]]$Raw,[int]$MaxBytes=67108864,[int]$MaxEntries=100000){
 if($MaxBytes -lt 1 -or $MaxBytes -gt 67108864 -or $MaxEntries -lt 1 -or $MaxEntries -gt 100000 -or !$Raw -or $Raw.Length -gt $MaxBytes -or $Raw[$Raw.Length-1] -ne 0){throw 'Malformed/truncated or oversized raw NUL git tree.'}
 $cursor=0;$count=0
 while($cursor -lt $Raw.Length){$next=[Array]::IndexOf($Raw,[byte]0,$cursor);if($next -lt 0){throw 'Truncated git tree.'};$count++;if($count -gt $MaxEntries){throw 'Git tree entry cap exceeded.'};$cursor=$next+1}
 $utf8=[Text.UTF8Encoding]::new($false,$true)
 $text=$utf8.GetString($Raw)
 $parts=$text.Split([char]0)
 if($parts.Length -lt 2 -or $parts.Length-1 -gt $MaxEntries){throw 'Git tree entry cap exceeded or empty tree.'}
 $records=[Collections.Specialized.OrderedDictionary]::new([StringComparer]::Ordinal)
 for($index=0;$index -lt $parts.Length-1;$index++){
  $match=[regex]::Match($parts[$index],'\A(100644|100755) blob ([a-f0-9]{40})\t(.+)\z',[Text.RegularExpressions.RegexOptions]::Singleline)
  if(!$match.Success){throw 'Malformed git tree record, nonblob, symlink or gitlink.'}
  $path=$match.Groups[3].Value
  if($records.Contains($path)){throw 'Duplicate ordinal git tree path.'}
  $records.Add($path,@{mode=$match.Groups[1].Value;blob=$match.Groups[2].Value})
 }
 return ,$records
}

function Assert-CommittedTreePath([string]$Path){
 if(!$Path -or $Path.Length -gt 2048 -or $Path -match '[\x00-\x1f\x7f\\:<>"|?*]' -or $Path.StartsWith('/') -or $Path.EndsWith('/')){throw 'Unsafe committed tree path.'}
 foreach($part in $Path.Split('/')){
  if(!$part -or $part -in @('.','..') -or $part.EndsWith('.') -or $part.EndsWith(' ') -or $part -match '^(?i:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)'){throw 'Unsafe committed tree path component.'}
 }
}

function Write-CommittedTreeReceipt([string]$Path,$Receipt){
 # Caller rechecks its existing ancestor policy immediately before this call.
 # CreateNew, unlike check-then-Set-Content, cannot overwrite a concurrent writer.
 $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($Receipt|ConvertTo-Json -Depth 5))
 $stream=[IO.FileStream]::new($Path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
 try{$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()}
}

function Invoke-CommittedTreeInventory([string]$Repository,[string]$Commit,[scriptblock]$ObserveProcess,[scriptblock]$SaveReceipt,[int]$StdoutCap=67108864,[int]$StderrCap=65536,[int]$TimeoutMs=60000){
 if($Commit -cnotmatch '^[a-f0-9]{40}$' -or $StdoutCap -lt 1 -or $StdoutCap -gt 67108864 -or $StderrCap -lt 1 -or $StderrCap -gt 65536 -or $TimeoutMs -lt 1 -or $TimeoutMs -gt 60000 -or !$SaveReceipt){throw 'Invalid bounded tree invocation.'}
 $info=[Diagnostics.ProcessStartInfo]::new();$info.FileName=(Get-Command git.exe -ErrorAction Stop).Source
 # WorkingDirectory avoids any shell/string quoting of repository paths. The
 # only variable argument is already constrained to exactly forty hex digits.
 $info.WorkingDirectory=$Repository;$info.Arguments='ls-tree -r -z --full-tree '+$Commit
 $info.UseShellExecute=$false;$info.CreateNoWindow=$true;$info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true
 $process=[Diagnostics.Process]::new();$process.StartInfo=$info
 $stdout=[IO.MemoryStream]::new();$stderr=[IO.MemoryStream]::new();$clock=[Diagnostics.Stopwatch]::StartNew()
 $receipt=@{schema=1;kind='committed-tree-inventory';commit=$Commit;stdoutBytes=0;stderrBytes=0;stdoutReturnedBytes=0;stderrReturnedBytes=0;stdoutComplete=$false;stderrComplete=$false;stderrTruncated=$false;exitCode=$null;timedOut=$false;failed=$true;remainingOwned=$null;pid=$null;startUtc=$null;stderr='';stdoutCap=$StdoutCap;stderrCap=$StderrCap;timeoutMs=$TimeoutMs;noShell=$true}
 $started=$false;$failure=$null;$cleanupFailure=$null;$receiptFailure=$null;$records=$null
 try{
  if(!$process.Start()){throw 'Git tree process did not start.'};$started=$true
  $handle=$process.Handle;$start=$process.StartTime.ToUniversalTime();$receipt.pid=$process.Id;$receipt.startUtc=$start.ToString('o')
  if($ObserveProcess){& $ObserveProcess|Out-Null}
  $outBuffer=New-Object byte[] 65536;$errBuffer=New-Object byte[] 4096
  $outTask=$process.StandardOutput.BaseStream.ReadAsync($outBuffer,0,$outBuffer.Length);$errTask=$process.StandardError.BaseStream.ReadAsync($errBuffer,0,$errBuffer.Length)
  while($outTask -or $errTask -or !$process.HasExited){
   if($clock.ElapsedMilliseconds -ge $TimeoutMs){$receipt.timedOut=$true;throw 'Git tree process deadline exceeded.'}
   foreach($channel in @('out','err')){
    $task=if($channel -ceq 'out'){$outTask}else{$errTask};if(!$task -or !$task.IsCompleted){continue}
    $count=$task.GetAwaiter().GetResult();$stream=if($channel -ceq 'out'){$stdout}else{$stderr};$buffer=if($channel -ceq 'out'){$outBuffer}else{$errBuffer};$cap=if($channel -ceq 'out'){$StdoutCap}else{$StderrCap}
    if($channel -ceq 'out'){$receipt.stdoutReturnedBytes+=$count}else{$receipt.stderrReturnedBytes+=$count}
    if($stream.Length+$count -gt $cap){$remaining=[int]($cap-$stream.Length);if($remaining -gt 0){$stream.Write($buffer,0,$remaining)};if($channel -ceq 'err'){$receipt.stderrTruncated=$true};throw "Git tree $channel byte cap exceeded."}
    if($count){$stream.Write($buffer,0,$count)}
    if($channel -ceq 'out'){$outTask=if($count){$process.StandardOutput.BaseStream.ReadAsync($outBuffer,0,$outBuffer.Length)}else{$receipt.stdoutComplete=$true;$null}}
    else{$errTask=if($count){$process.StandardError.BaseStream.ReadAsync($errBuffer,0,$errBuffer.Length)}else{$receipt.stderrComplete=$true;$null}}
   }
   if($outTask -or $errTask -or !$process.HasExited){[Threading.Thread]::Sleep(10)}
  }
  $process.WaitForExit();$receipt.exitCode=$process.ExitCode
  if($process.ExitCode -ne 0){throw 'Git tree process returned nonzero.'}
  $records=ConvertFrom-CommittedTreeBytes $stdout.ToArray() $StdoutCap
  foreach($path in $records.Keys){Assert-CommittedTreePath $path}
  $receipt.failed=$false
 }catch{$failure=$_;throw}finally{
  try{
   if($started -and !$process.HasExited){
    # Never kill a PID-only replacement or arbitrary descendant. This direct
    # process object/held handle must still have the original exact start time.
    if($process.StartTime.ToUniversalTime() -eq $start){$process.Kill();[void]$process.WaitForExit(1000)}
   }
   $receipt.remainingOwned=if($started){!$process.HasExited}else{$false}
   if($started -and $process.HasExited){$receipt.exitCode=$process.ExitCode}
   if($receipt.remainingOwned){$receipt.failed=$true;throw 'Original git tree process remains after bounded cleanup.'}
  }catch{
   $cleanupFailure=$_;$receipt.failed=$true;$receipt.cleanupError=$_.Exception.Message
  }finally{
   $clock.Stop();$receipt.stdoutBytes=$stdout.Length;$receipt.stderrBytes=$stderr.Length
   $receipt.stderrRawBase64=[Convert]::ToBase64String($stderr.ToArray());$receipt.stderr=[Text.Encoding]::UTF8.GetString($stderr.ToArray());$receipt.elapsedMs=$clock.ElapsedMilliseconds
   if($failure){$message=$failure.Exception.Message;$receipt.error=$message.Substring(0,[Math]::Min(4096,$message.Length))}
   $receiptFailure=$null
   try{& $SaveReceipt $receipt|Out-Null}catch{$receiptFailure=$_}finally{$stdout.Dispose();$stderr.Dispose();$process.Dispose()}
   # A secondary publication/cleanup problem must not replace the primary
   # process/callback error. Preserve secondary facts on that exact exception.
   if($failure){
    if($cleanupFailure){$failure.Exception.Data['TreeCleanupError']=$cleanupFailure.Exception.Message}
    if($receiptFailure){$failure.Exception.Data['TreeReceiptPublicationError']=$receiptFailure.Exception.Message}
   }elseif($cleanupFailure){
    if($receiptFailure){$cleanupFailure.Exception.Data['TreeReceiptPublicationError']=$receiptFailure.Exception.Message};throw $cleanupFailure
   }elseif($receiptFailure){throw $receiptFailure}
  }
 }
 return ,$records
}
