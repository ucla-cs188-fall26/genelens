param([switch]$Delete)
$ErrorActionPreference='Stop'
$archiveRoot='D:\BioLens-Verification-Archive\captures'
$names=@('full-0ed5121-v1','full-1e51e74-v1','full-1e51e74-v2','full-D02Xevgs-4584d24-v1','full-D02Xevgs-4584d24-v2','full-520354f-672-v1','full-520354f-672-v2')
function Visit-Suite($suite){
 foreach($spec in $suite.specs){
  if(!$spec.ok){continue}
  foreach($test in $spec.tests){
   if($test.expectedStatus -ne 'passed' -or $test.status -ne 'expected' -or !$test.results){continue}
   if(@($test.results | Where-Object {$_.status -ne 'passed'}).Count){continue}
   foreach($result in $test.results){foreach($attachment in $result.attachments){
    if($attachment.name -eq 'trace' -and $attachment.contentType -eq 'application/zip' -and $attachment.path){$attachment.path}
   }}
  }
 }
 foreach($child in $suite.suites){Visit-Suite $child}
}
$targets=@()
foreach($name in $names){
 $capture=(Resolve-Path -LiteralPath (Join-Path $archiveRoot $name)).Path
 if((Split-Path $capture -Parent) -ne $archiveRoot){throw 'Capture outside explicit archive root'}
 $reports=@(Get-ChildItem -LiteralPath $capture -Directory | Where-Object {$_.Name -match '^partition\d+$'} | ForEach-Object {Join-Path $_.FullName 'report.json'} | Where-Object {Test-Path -LiteralPath $_ -PathType Leaf})
 foreach($reportPath in $reports){
  $report=Get-Content -LiteralPath $reportPath -Raw | ConvertFrom-Json
  foreach($suite in $report.suites){foreach($candidate in (Visit-Suite $suite)){
   $absolute=[IO.Path]::GetFullPath($candidate)
   if(!$absolute.StartsWith($capture+'\',[StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($absolute) -ne 'trace.zip'){throw 'Unexpected attachment target'}
   if(!(Test-Path -LiteralPath $absolute -PathType Leaf)){continue}
   $cursor=Get-Item -LiteralPath $absolute
   while($cursor.FullName -ne $capture){
    if($cursor.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Refusing reparse-point target/ancestor'}
    $cursor=Get-Item -LiteralPath (Split-Path $cursor.FullName -Parent)
   }
   if($cursor.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Refusing linked capture'}
   $file=Get-Item -LiteralPath $absolute
   $targets+=[pscustomobject]@{path=$absolute;bytes=$file.Length;report=$reportPath}
  }}
 }
}
$targets=@($targets | Sort-Object path -Unique)
$total=($targets | Measure-Object bytes -Sum).Sum
Write-Output (ConvertTo-Json -InputObject @{mode=$(if($Delete){'delete'}else{'plan'});files=$targets.Count;bytes=$total;gib=[math]::Round($total/1GB,3);scope='Only trace.zip attachments of wholly passing expected tests in seven explicit obsolete captures; preserve reports, failed traces, snapshots, datasets and recent captures'} -Compress)
foreach($target in $targets){
 if($Delete){
  $current=Get-Item -LiteralPath $target.path
  if($current.Length -ne $target.bytes -or ($current.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Target changed since inventory'}
  Remove-Item -LiteralPath $target.path -Force
 }
 Write-Output (ConvertTo-Json -InputObject $target -Compress)
}
