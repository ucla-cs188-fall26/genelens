param([string]$Label,[string]$OutputRoot,[int]$MaxCases=24)
$ErrorActionPreference='Stop'
if(!$Label -or !$OutputRoot){throw 'Provide unique Label and absolute OutputRoot.'}
if($MaxCases -lt 1 -or $MaxCases -gt 24){throw 'MaxCases must be 1 through24.'}
$discovery = & npx playwright test --list
if($LASTEXITCODE -ne 0){throw 'Discovery failed'}
$files=$discovery | Where-Object {$_ -match '^\s+[^ ]+\.spec\.js:'} | ForEach-Object {($_.Trim() -split ':')[0]} | Group-Object
$partitions=[System.Collections.Generic.List[object]]::new()
$current=@();$count=0
foreach($file in $files){
  if($file.Name -in @('v4-gesture-matrix.spec.js','v4-tool-parity.spec.js')){continue}
  if($count -gt 0 -and $count+$file.Count -gt $MaxCases){$partitions.Add(@{files=$current;count=$count});$current=@();$count=0}
  $current+=('e2e/'+$file.Name);$count+=$file.Count
}
if($count){$partitions.Add(@{files=$current;count=$count})}
foreach($name in @('v4-gesture-matrix.spec.js','v4-tool-parity.spec.js')){
  $item=$files | Where-Object Name -eq $name
  if(!$item){throw "Missing expected partition $name"}
  $partitions.Add(@{files=@('e2e/'+$name);count=$item.Count})
}
$total=($partitions | ForEach-Object {$_.count} | Measure-Object -Sum).Sum
Write-Output "Discovered $total cases in $($partitions.Count) quota partitions."
$env:BIOLENS_E2E_PRODUCTION='1';$env:BIOLENS_E2E_PORT='3111'
Remove-Item Env:BIOLENS_NATIVE_GPU -ErrorAction SilentlyContinue
Remove-Item Env:BIOLENS_CPU_PROFILE -ErrorAction SilentlyContinue
Remove-Item Env:BIOLENS_MIXED_DURATION_MS -ErrorAction SilentlyContinue
Remove-Item Env:BIOLENS_MIXED_CYCLES -ErrorAction SilentlyContinue
Remove-Item Env:BIOLENS_MIXED_PACE_MS -ErrorAction SilentlyContinue
$failed=@();$index=0
foreach($partition in $partitions){
  $index++;$tag=$Label+'-part'+$index
  $env:BIOLENS_DATA=Join-Path $env:TEMP ('biolens-'+$tag+'-'+[guid]::NewGuid().ToString('N'))
  $env:PLAYWRIGHT_JSON_OUTPUT_FILE=Join-Path $env:TEMP ('biolens-'+$tag+'-report.json')
  $output=Join-Path $OutputRoot $tag
  Write-Output "Starting partition $index/$($partitions.Count): $($partition.count) cases."
  $caseFiles=[string[]]$partition.files
  & npx playwright test @caseFiles '--reporter=line,json' "--output=$output"
  $result=$LASTEXITCODE
  if(Test-Path -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE){Copy-Item -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_FILE -Destination (Join-Path $OutputRoot ($tag+'-report.json'))}
  Write-Output "Completed partition $index with exit code $result."
  if($result -ne 0){$failed+=$index}
}
Write-Output "Partitioned verification complete. Discovered=$total; failed partitions=$($failed -join ',')."
if($failed.Count){exit 1}
