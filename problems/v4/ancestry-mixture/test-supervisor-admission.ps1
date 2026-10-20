# Offline actual helpers with generated memory streams; no body/CIM/process/data.
$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'supervise-standard-json-v2.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Supervisor parse failure'}
foreach($name in @('Assert-That','Assert-Time','New-Pipe','Pump-Pipe','Io','Admit-Ready','Observe-Process')){
 $defs=@($ast.FindAll({param($n)$n -is [Management.Automation.Language.FunctionDefinitionAst]},$false)|Where-Object Name -eq $name)
 if($defs.Count -ne 1){throw 'Missing exact admission helper'}
 . ([scriptblock]::Create($defs[0].Extent.Text))
}
function Refuses([scriptblock]$Body){$failed=$false;try{& $Body}catch{$failed=$true};if(-not $failed){throw 'Expected admission rejection'}}
function Ready([byte]$Phase,[int]$ChildId){
 $bytes=New-Object byte[] 77;$bytes[0]=64;$bytes[1]=$Phase;$bytes[76]=10;$digits=$ChildId.ToString('D10')
 for($i=0;$i -lt 64;$i++){$bytes[$i+2]=97};for($i=0;$i -lt 10;$i++){$bytes[$i+66]=[byte][int]$digits[$i]};return ,$bytes
}
function Token([byte]$Phase){$b=New-Object byte[] 67;$b[0]=33;$b[1]=$Phase;$b[66]=10;for($i=0;$i -lt 64;$i++){$b[$i+2]=97};return ,$b}
function Fixture([bool]$Extra=$false){
 $script:Clock=[Diagnostics.Stopwatch]::StartNew();$script:Nonce='a'*64;$script:AA=0;$script:AR=$null;$script:PythonPid=22
 $script:AB=New-Object byte[] 68;$script:AO=[IO.MemoryStream]::new();$bytes=(Token 78)+(Token 80);if($Extra){$bytes+=[byte]1};$script:AI=[IO.MemoryStream]::new([byte[]]$bytes)
 $script:NodeOutput=[IO.MemoryStream]::new()
 $script:node=[pscustomobject]@{Id=11;StandardInput=[pscustomobject]@{BaseStream=$script:NodeOutput}}
}
Fixture
$op=New-Pipe ([IO.MemoryStream]::new((Ready 78 11))) 4096;Pump-Pipe $op $true
if($script:AR.Id -ne 11){throw 'Expected original Node hint'}
Admit-Ready
if($script:AA -ne 78 -or $script:NodeOutput.Length -ne 67){throw 'Expected single Node release'}
$op=New-Pipe ([IO.MemoryStream]::new((Ready 80 22))) 4096;Pump-Pipe $op $true;Admit-Ready
if($script:AA -ne 80 -or $script:NodeOutput.ToArray().Length -ne 134 -or $script:AO.Length -ne 154){throw 'Expected Python release after EOF'}
Fixture $true
$op=New-Pipe ([IO.MemoryStream]::new((Ready 78 11))) 4096;Pump-Pipe $op $true;Admit-Ready
$op=New-Pipe ([IO.MemoryStream]::new((Ready 80 22))) 4096;Pump-Pipe $op $true
Refuses {Admit-Ready}
if($script:NodeOutput.Length -ne 67 -or $script:AA -ne 78){throw 'Extra EOF byte admitted Python'}
Fixture
$bad=Ready 78 11;$bad[2]=98;$op=New-Pipe ([IO.MemoryStream]::new($bad)) 4096
Refuses {Pump-Pipe $op $true}
Fixture
$op=New-Pipe ([IO.MemoryStream]::new((Ready 80 22))) 4096;Pump-Pipe $op $true
Refuses {Admit-Ready}
if($script:NodeOutput.Length -ne 0){throw 'Wrong phase wrote control token'}
# Real buffering contract: completion of a small write is not peer visibility.
$peer=[IO.MemoryStream]::new();$buffered=[IO.BufferedStream]::new($peer,256);$token=Token 78
try{
 $buffered.WriteAsync($token,0,67).GetAwaiter().GetResult()
 if($peer.Length -ne 0){throw 'Buffered fixture did not retain small write'}
 $buffered.FlushAsync().GetAwaiter().GetResult()
 if($peer.Length -ne 67){throw 'Flush did not expose exact token'}
}finally{$buffered.Dispose()}
Fixture
$buffered=[IO.BufferedStream]::new($script:NodeOutput,256);$node.StandardInput.BaseStream=$buffered
try{
 $op=New-Pipe ([IO.MemoryStream]::new((Ready 78 11))) 4096;Pump-Pipe $op $true;Admit-Ready
 if($script:AA -ne 78 -or $script:NodeOutput.Length -ne 67){throw 'Node release advanced before peer-visible flush'}
}finally{$buffered.Dispose()}
$probe=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'test-standard-json-v2-supervisor-owned-probe.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Probe parse failure'}
foreach($name in @('Require','Read-AdmissionReady','New-AdmissionRelease','Match-Signal')){
 $defs=@($probe.FindAll({param($n)$n -is [Management.Automation.Language.FunctionDefinitionAst]},$false)|Where-Object Name -eq $name)
 if($defs.Count -ne 1){throw 'Missing exact outer admission helper'}
 . ([scriptblock]::Create($defs[0].Extent.Text))
}
$record=Ready 78 11;$pipe=@{Buffer=$record;Count=77}
$value=Read-AdmissionReady $pipe 0 0 ('a'*64)
if($value.Pid -ne 11 -or $value.Phase -ne 78){throw 'Outer ready parser mismatch'}
Refuses {Read-AdmissionReady $pipe 0 78 ('a'*64)}
Refuses {Read-AdmissionReady $pipe 0 0 ('b'*64)}
$record=Ready 78 0;Refuses {Read-AdmissionReady @{Buffer=$record;Count=77} 0 0 ('a'*64)}
$release=New-AdmissionRelease 80 ('a'*64)
if($release.Length -ne 67 -or $release[0] -ne 33 -or $release[1] -ne 80 -or $release[66] -ne 10){throw 'Outer fixed release mismatch'}
$script:Clock=[pscustomobject]@{ElapsedMilliseconds=28000};$script:LaunchedAfterExpiry=$false
Refuses {Io {$script:LaunchedAfterExpiry=$true;[Threading.Tasks.Task]::CompletedTask}}
if($script:LaunchedAfterExpiry){throw 'Expired owner initiated new I/O'}
# Actual Io helper: a pending task can complete later, but the original failure
# still dominates the ACTUAL production acceptance predicate. No cancellation or
# physical I/O claim: this is a controlled task and an immutable failed outcome.
$assignments=@($ast.FindAll({param($n)$n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left -is [Management.Automation.Language.VariableExpressionAst] -and $n.Left.VariablePath.UserPath -ceq 'ok'},$true))
if($assignments.Count -ne 1){throw 'Missing exact production acceptance predicate'}
$acceptance=[scriptblock]::Create($assignments[0].Extent.Text+';return $ok')
$script:Clock=[pscustomobject]@{ElapsedMilliseconds=27999};$script:WriteAttempts=0
$pending=[Threading.Tasks.TaskCompletionSource[object]]::new()
$okRun=$false;$original=$null;$script:IoCleanupUncertain=$false
try{[void](Io {$script:WriteAttempts++;$pending.Task});$okRun=$true}catch{
 if($_.Exception.Message -cne 'READ_UNCERTAIN'){throw};$original=$_
}
if($null -eq $original -or $pending.Task.IsCompleted -or $script:WriteAttempts -ne 1){throw 'Pending task failure fixture did not exercise actual timeout'}
$firstFailure=$original
$pending.SetResult($null)
if(-not $pending.Task.IsCompleted -or (& $acceptance)){throw 'Late task completion promoted failed attempt'}
$okRun=$true
if((& $acceptance)){throw 'Late successful work overrode original failed outcome'}
$script:Clock=[pscustomobject]@{ElapsedMilliseconds=28000}
Refuses {Io {$script:WriteAttempts++;[Threading.Tasks.Task]::CompletedTask}}
if($script:WriteAttempts -ne 1 -or -not [object]::ReferenceEquals($firstFailure,$original)){throw 'Retired attempt reenqueued or lost original failure'}
# Actual observation helper quota: exact first statements prove no management
# constructor/subscription/query precedes the quota gate. Runtime rejection must
# leave all18 spent permits unchanged; never execute a query in this fixture.
$observe=@($ast.FindAll({param($n)$n -is [Management.Automation.Language.FunctionDefinitionAst]},$false)|Where-Object Name -eq 'Observe-Process')
if($observe.Count -ne 1 -or $observe[0].Body.EndBlock.Statements[0].Extent.Text -cne 'Assert-Time $Until' -or $observe[0].Body.EndBlock.Statements[1].Extent.Text -cne "Assert-That (`$script:Observations.Count -lt 18) 'IDENTITY_PERMITS'"){throw 'Management quota no longer precedes all observation work'}
$script:Clock=[pscustomobject]@{ElapsedMilliseconds=0}
$script:Observations=[Collections.Generic.List[object]]::new()
for($i=0;$i -lt 18;$i++){$script:Observations.Add([pscustomobject]@{FixturePermit=$i})}
$quotaRefused=$false
try{Observe-Process 123 30000}catch{if($_.Exception.Message -cne 'IDENTITY_PERMITS'){throw};$quotaRefused=$true}
if(-not $quotaRefused -or $script:Observations.Count -ne 18){throw 'Exhausted identity quota executed or spent extra permit'}
[Console]::WriteLine('ADMISSION_HELPERS_OFFLINE_PASS')
