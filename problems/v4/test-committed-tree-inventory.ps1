param([switch]$IncludeGitFixture)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'committed-tree-inventory.ps1')
$checks=0
function Check([bool]$condition,[string]$message){if(!$condition){throw $message};$script:checks++}
function Reject([scriptblock]$action,[string]$message){$rejected=$false;try{& $action|Out-Null}catch{$rejected=$true};Check $rejected $message}
function Raw([string]$text){return ,([Text.UTF8Encoding]::new($false,$true).GetBytes($text))}
$oid='a'*40;$other='b'*40
$unicodeName='Unicode-'+[char]0x03bb+'.txt'
$records=ConvertFrom-CommittedTreeBytes (Raw ("100644 blob $oid`ta space.txt`0"+"100755 blob $other`t$unicodeName`0"))
Check ($records.Count -eq 2 -and $records['a space.txt'].blob -ceq $oid -and $records[$unicodeName].mode -ceq '100755') 'Literal path/mode/blob parsing changed.'
foreach($path in $records.Keys){Assert-CommittedTreePath $path;$checks++}
$case=ConvertFrom-CommittedTreeBytes (Raw ("100644 blob $oid`tA.txt`0"+"100644 blob $other`ta.txt`0"))
Check ($case.Count -eq 2 -and $case['A.txt'].blob -cne $case['a.txt'].blob) 'Ordinal case identity was folded.'
Check ((@($case.Keys) -join ',') -ceq 'A.txt,a.txt') 'Raw Git record order changed.'
foreach($literal in @("tab`tname.txt","line`nname.txt")){
 $parsed=ConvertFrom-CommittedTreeBytes (Raw "100644 blob $oid`t$literal`0")
 Check ($parsed.Contains($literal)) 'NUL parser reinterpreted literal tab/newline as Git quoted text.'
 Reject {Assert-CommittedTreePath $literal} 'Unsafe control path passed filesystem policy.'
}
foreach($text in @('',"100644 blob $oid`tfile", "100644 blob $oid`tfile`0trailing", "100644 blob $oid`tfile`0`0", ("100644 blob $oid`tfile`0"+"100644 blob $other`tfile`0"), "120000 blob $oid`tlink`0", "160000 commit $oid`tmodule`0", "040000 tree $oid`tdir`0", "100644 blob bad`tfile`0")){
 Reject {ConvertFrom-CommittedTreeBytes (Raw $text)} 'Malformed/truncated/duplicate/nonblob tree accepted.'
}
Reject {ConvertFrom-CommittedTreeBytes ([byte[]]@(0xff,0))} 'Invalid UTF8 accepted.'
Reject {ConvertFrom-CommittedTreeBytes (Raw "100644 blob $oid`tfile`0") 2} 'Raw stdout byte cap bypassed.'
Reject {ConvertFrom-CommittedTreeBytes (Raw ("100644 blob $oid`ta`0"+"100644 blob $oid`tb`0")) 1000 1} 'Tree entry cap bypassed.'
Reject {Invoke-CommittedTreeInventory 'unused' ('a'*40) {} {} 10 10 0} 'Invalid metadata deadline accepted.'
foreach($path in @('../x','a/../b','/absolute','C:/absolute','a\b','a//b','a/','a/.','con.txt','NUL','a/end.','a/end ','x:y',('a'*2049))){Reject {Assert-CommittedTreePath $path} 'Unsafe tree path accepted.'}
foreach($launcher in @('run-focused-regressions-frozen.ps1','run-full-census-frozen.ps1')){
 $source=Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot $launcher)
 Check ($source.Contains('$committedTree=Invoke-CommittedTreeInventory $repo $RuntimeCommit')) 'Caller missing one-tree acquisition.'
 Check (!$source.Contains('rev-parse "${RuntimeCommit}:$file"')) 'Per-file expected-blob Git process remains.'
 Check ($source.Contains('& git -C $repo hash-object "--path=$file" (Join-Path $snapshot $file)')) 'Actual per-file Git filter semantics weakened.'
 Check ($source.Contains('Assert-SafeAncestors (Join-Path $snapshot $file)') -and $source.Contains('gitBlob=$actual;sha256=(Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash')) 'Original path/rawSHA/blob checks changed.'
 Check ($source.Contains("throw 'Committed tree helper differs from archived candidate; no fallback.'")) 'Archived helper identity gate absent.'
 Check ($source.Contains("'preparation-source-tree-process.json'") -and $source.Contains("'prepared-source-tree-process.json'")) 'Separate immutable process receipts absent.'
 Check ($source.Contains('Assert-SafeAncestors $treeReceiptPath;Write-CommittedTreeReceipt $treeReceiptPath $receipt')) 'Caller receipt publication is not exclusive with immediate ancestor recheck.'
}
if($IncludeGitFixture){
 $fixture=Join-Path ([IO.Path]::GetTempPath()) ('biolens-tree-fixture-'+[Guid]::NewGuid().ToString('N'));[void][IO.Directory]::CreateDirectory($fixture)
 try{
  & git -C $fixture init --quiet;if($LASTEXITCODE){throw 'Generated Git fixture init failed.'}
  [IO.File]::WriteAllText((Join-Path $fixture '.gitattributes'),"*.txt text eol=crlf`n",[Text.UTF8Encoding]::new($false))
  [IO.File]::WriteAllBytes((Join-Path $fixture 'a space.txt'),[Text.Encoding]::ASCII.GetBytes("first`r`nsecond`r`n"))
  [IO.File]::WriteAllText((Join-Path $fixture $unicodeName),'literal unicode path',[Text.UTF8Encoding]::new($false))
  [IO.File]::WriteAllText((Join-Path $fixture 'executable.sh'),"#!/bin/sh`nexit 0`n",[Text.UTF8Encoding]::new($false))
  & git -C $fixture add --all;if($LASTEXITCODE){throw 'Generated Git add failed.'}
  & git -C $fixture update-index --chmod=+x executable.sh;if($LASTEXITCODE){throw 'Generated executable mode setup failed.'}
  & git -C $fixture -c user.name=Fixture -c user.email=fixture@example.invalid commit --quiet -m fixture;if($LASTEXITCODE){throw 'Generated Git commit failed.'}
  $commit=(& git -C $fixture rev-parse HEAD).Trim();$receipts=[Collections.Generic.List[object]]::new()
  $tree=Invoke-CommittedTreeInventory $fixture $commit {} {param($receipt)$receipts.Add($receipt)}
  Check ($tree['executable.sh'].mode -ceq '100755') 'Actual Git executable mode not retained.'
  foreach($path in $tree.Keys){$oracle=(& git -C $fixture rev-parse "${commit}:$path").Trim();$actual=(& git -C $fixture hash-object "--path=$path" (Join-Path $fixture $path)).Trim();Check ($tree[$path].blob -ceq $oracle -and $actual -ceq $oracle) 'Batched expected blob differs from original rev-parse/filter oracle.'}
  Check ($receipts.Count -eq 1 -and !$receipts[0].failed -and $receipts[0].exitCode -eq 0 -and !$receipts[0].remainingOwned) 'Real process completion/cleanup receipt missing.'
  $badReceipts=[Collections.Generic.List[object]]::new();Reject {Invoke-CommittedTreeInventory $fixture ('0'*40) {} {param($receipt)$badReceipts.Add($receipt)}} 'Nonzero real git exit accepted.'
  Check ($badReceipts.Count -eq 1 -and $badReceipts[0].exitCode -ne 0 -and $badReceipts[0].stderrBytes -gt 0 -and !$badReceipts[0].remainingOwned) 'Failed real Git stderr/cleanup not retained.'
  $errReceipts=[Collections.Generic.List[object]]::new();Reject {Invoke-CommittedTreeInventory $fixture ('0'*40) {} {param($receipt)$errReceipts.Add($receipt)} 67108864 1} 'Real stderr overflow accepted.'
  Check ($errReceipts.Count -eq 1 -and $errReceipts[0].failed -and $errReceipts[0].stderrTruncated -and [Convert]::FromBase64String($errReceipts[0].stderrRawBase64).Length -eq 1 -and !$errReceipts[0].remainingOwned) 'Bounded raw stderr prefix/cleanup missing.'
  $capReceipts=[Collections.Generic.List[object]]::new();Reject {Invoke-CommittedTreeInventory $fixture $commit {} {param($receipt)$capReceipts.Add($receipt)} 1} 'Real stdout overflow accepted.'
  Check ($capReceipts.Count -eq 1 -and $capReceipts[0].failed -and !$capReceipts[0].remainingOwned -and $capReceipts[0].stdoutBytes -le 1) 'Stdout cap cleanup/retention failed.'
  $observerReceipts=[Collections.Generic.List[object]]::new();$observerError=$null
  try{Invoke-CommittedTreeInventory $fixture $commit {throw 'observer primary failure'} {param($receipt)$observerReceipts.Add($receipt)}|Out-Null}catch{$observerError=$_}
  Check ($null -ne $observerError -and $observerError.Exception.Message -ceq 'observer primary failure' -and $observerReceipts.Count -eq 1 -and $observerReceipts[0].failed -and !$observerReceipts[0].remainingOwned -and $observerReceipts[0].pid -gt 0) 'Observer callback failure did not clean exact started process and preserve original error.'
  $secondaryError=$null
  try{Invoke-CommittedTreeInventory $fixture $commit {throw 'observer primary failure'} {throw 'receipt secondary failure'}|Out-Null}catch{$secondaryError=$_}
  Check ($null -ne $secondaryError -and $secondaryError.Exception.Message -ceq 'observer primary failure' -and $secondaryError.Exception.Data['TreeReceiptPublicationError'] -ceq 'receipt secondary failure') 'Receipt publication replaced the primary process/callback error.'
  $deadlineReceipts=[Collections.Generic.List[object]]::new()
  # Deterministically cross the actual wall deadline through the already-public
  # observer seam; use the real resolved Git executable, never a fake binary.
  Reject {Invoke-CommittedTreeInventory $fixture $commit {[Threading.Thread]::Sleep(60)} {param($receipt)$deadlineReceipts.Add($receipt)} 67108864 65536 20} 'Expired metadata deadline accepted.'
  Check ($deadlineReceipts.Count -eq 1 -and $deadlineReceipts[0].timedOut -and $deadlineReceipts[0].failed -and !$deadlineReceipts[0].remainingOwned -and $deadlineReceipts[0].elapsedMs -ge 20) 'Deadline expiration/owned cleanup not retained.'
  $receiptPath=Join-Path $fixture 'exclusive-receipt.json';Write-CommittedTreeReceipt $receiptPath @{first=$true};$originalReceipt=[IO.File]::ReadAllBytes($receiptPath)
  Reject {Write-CommittedTreeReceipt $receiptPath @{second=$true}} 'Concurrent/existing receipt could be overwritten.'
  Check ([Convert]::ToBase64String([IO.File]::ReadAllBytes($receiptPath)) -ceq [Convert]::ToBase64String($originalReceipt)) 'Exclusive collision changed original receipt bytes.'
 }finally{
  $resolved=[IO.Path]::GetFullPath($fixture);$temp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\','/')+[IO.Path]::DirectorySeparatorChar
  if(!$resolved.StartsWith($temp,[StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($resolved) -notmatch '^biolens-tree-fixture-[a-f0-9]{32}$'){throw 'Refuse unsafe generated fixture cleanup.'}
  Remove-Item -LiteralPath $resolved -Recurse -Force
 }
}
Write-Output "COMMITTED TREE CHECKS: $checks; generated Git fixture enabled=$($IncludeGitFixture.IsPresent). No capture/discovery/browser/data reads."
