# Pure source-extracted profile validation. Never dot-source the launcher body:
# that body performs real source checks, capture preparation and browser launch.
$ErrorActionPreference='Stop'
$tokens=$null;$parseErrors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'run-focused-regressions-frozen.ps1'),[ref]$tokens,[ref]$parseErrors)
if($parseErrors.Count){throw 'Launcher source parse failed.'}
foreach($name in @('Get-FocusedSelectionProfile','Assert-FocusedPreparedProfile','Assert-FocusedPlanHash','Assert-FocusedRepositoryRoot','Assert-FocusedSocketDiagnosticOff')){
 $definitions=@($ast.FindAll({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name},$true))
 if($definitions.Count -ne 1){throw "Expected one pure function: $name"}
 Invoke-Expression $definitions[0].Extent.Text
}
$checks=0
function Check([bool]$condition,[string]$message){if(!$condition){throw $message};$script:checks++}
function Reject([scriptblock]$action,[string]$message){$rejected=$false;try{& $action}catch{$rejected=$true};Check $rejected $message}
function New-Plan($profile,[bool]$legacy=$false){
 $plan=@{fullCases=$profile.fullCases;fullFiles=$profile.fullFiles;selected=@(1..$profile.selectedCases|ForEach-Object {@{id="case$_"}});caseFiles=@($profile.caseCounts.Keys|ForEach-Object {'e2e/'+$_})}
 if(!$legacy){$plan.selectionProfile=$profile.name;$plan.expectedDiscovery=@{fullCases=$profile.fullCases;fullFiles=$profile.fullFiles;selectedCases=$profile.selectedCases;caseCounts=$profile.caseCounts}}
 return ($plan|ConvertTo-Json -Depth 8|ConvertFrom-Json)
}
$old=Get-FocusedSelectionProfile 'original16-v1'
$new=Get-FocusedSelectionProfile 'endpoint28-v1'
$ui=Get-FocusedSelectionProfile 'ui34-v1'
$ownership=Get-FocusedSelectionProfile 'ownership26-v1'
$interaction=Get-FocusedSelectionProfile 'interaction30-v1'
$repairs=Get-FocusedSelectionProfile 'repairs60-v1'
$successor=Get-FocusedSelectionProfile 'repairs66-v1'
$editor=Get-FocusedSelectionProfile 'editor4-v1'
$manager=Get-FocusedSelectionProfile 'editor-manager6-v1'
$regression=Get-FocusedSelectionProfile 'regression18-v1'
Check ($regression.fullCases -eq 672 -and $regression.fullFiles -eq 165 -and $regression.selectedCases -eq 18 -and $regression.caseCounts.Count -eq 6) 'Regression profile census changed.'
$regressionCounts=[ordered]@{'v4-construct-browse-return.spec.js'=2;'v4-continuity.spec.js'=6;'v4-cross-level-highlight.spec.js'=4;'v4-indel-domain-pan.spec.js'=2;'v4-lowercase-result-handoff.spec.js'=2;'v4-reference-ownership.spec.js'=2}
Check (@(Compare-Object @($regressionCounts.Keys) @($regression.caseCounts.Keys) -CaseSensitive).Count -eq 0) 'Regression whole-file set changed.'
foreach($file in $regressionCounts.Keys){Check ($regression.caseCounts[$file] -eq $regressionCounts[$file]) "Regression whole-file count changed: $file"}
Check ((($regression.caseCounts.Values|Measure-Object -Sum).Sum) -eq 18) 'Regression selection sum changed.'
Assert-FocusedPreparedProfile (New-Plan $regression) $regression;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $regression $true) $regression} 'Unprofiled regression plan accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $manager) $regression} 'Manager scope accepted as regression.'
Reject {Assert-FocusedPreparedProfile (New-Plan $regression) $manager} 'Regression scope accepted as manager.'
foreach($expectedHash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'regression18-v1' $expectedHash ('a'*64)} 'Missing, malformed or wrong regression hash accepted.'}
Assert-FocusedPlanHash 'regression18-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'regression18-v1' ('a'*64) ('a'*63)} 'Malformed actual regression hash accepted.'
foreach($field in @('fullCases','fullFiles')){
 $regressionPlan=New-Plan $regression;$regressionPlan.$field++
 Reject {Assert-FocusedPreparedProfile $regressionPlan $regression} "Changed regression full census accepted: $field"
}
$regressionPlan=New-Plan $regression;$regressionPlan.caseFiles[0]='e2e/unreviewed.spec.js'
Reject {Assert-FocusedPreparedProfile $regressionPlan $regression} 'Arbitrary regression filename accepted.'
$regressionPlan=New-Plan $regression;$regressionPlan.expectedDiscovery.caseCounts.'v4-continuity.spec.js'=5
Reject {Assert-FocusedPreparedProfile $regressionPlan $regression} 'Reduced regression whole-file count accepted.'
$regressionPlan=New-Plan $regression;$regressionPlan.selected=@($regressionPlan.selected|Select-Object -Skip 1)
Reject {Assert-FocusedPreparedProfile $regressionPlan $regression} 'Missing regression case accepted.'
Reject {Get-FocusedSelectionProfile 'REGRESSION18-V1'} 'Nonexact regression profile accepted.'
Check ($manager.fullCases -eq 672 -and $manager.fullFiles -eq 165 -and $manager.selectedCases -eq 6 -and $manager.caseCounts.Count -eq 2) 'Editor/manager profile census changed.'
Check ($manager.caseCounts['v4-broad-lod-working-editor.spec.js'] -eq 4 -and $manager.caseCounts['v4-project-annotation-manager-browse.spec.js'] -eq 2) 'Editor/manager whole-file scope changed.'
Assert-FocusedPreparedProfile (New-Plan $manager) $manager;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $editor) $manager} 'Historical editor plan accepted as manager scope.'
Reject {Assert-FocusedPreparedProfile (New-Plan $manager) $editor} 'Manager scope accepted as historical editor.'
Reject {Assert-FocusedPreparedProfile (New-Plan $manager $true) $manager} 'Unprofiled manager plan accepted.'
foreach($expectedHash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'editor-manager6-v1' $expectedHash ('a'*64)} 'Missing, malformed or wrong manager hash accepted.'}
Assert-FocusedPlanHash 'editor-manager6-v1' ('a'*64) ('A'*64);$checks++
$managerPlan=New-Plan $manager;$managerPlan.expectedDiscovery.caseCounts.'v4-project-annotation-manager-browse.spec.js'=1
Reject {Assert-FocusedPreparedProfile $managerPlan $manager} 'Reduced manager whole-file selection accepted.'
Reject {Get-FocusedSelectionProfile 'EDITOR-MANAGER6-V1'} 'Nonexact manager profile accepted.'
Check ($editor.fullCases -eq 670 -and $editor.fullFiles -eq 164 -and $editor.selectedCases -eq 4 -and $editor.caseCounts.Count -eq 1) 'Editor profile census changed.'
Check ($editor.caseCounts['v4-broad-lod-working-editor.spec.js'] -eq 4 -and (($editor.caseCounts.Values|Measure-Object -Sum).Sum) -eq 4) 'Editor whole-file scope changed.'
Assert-FocusedPreparedProfile (New-Plan $editor) $editor;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $editor $true) $editor} 'Unprofiled editor plan accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $successor) $editor} 'Repairs plan accepted as editor.'
Reject {Assert-FocusedPreparedProfile (New-Plan $editor) $successor} 'Editor plan accepted as repairs.'
foreach($expectedHash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'editor4-v1' $expectedHash ('a'*64)} 'Missing, malformed or wrong editor hash accepted.'}
Assert-FocusedPlanHash 'editor4-v1' ('a'*64) ('A'*64);$checks++
$editorPlan=New-Plan $editor;$editorPlan.caseFiles[0]='e2e/unreviewed.spec.js'
Reject {Assert-FocusedPreparedProfile $editorPlan $editor} 'Arbitrary editor filename accepted.'
$editorPlan=New-Plan $editor;$editorPlan.expectedDiscovery.caseCounts.'v4-broad-lod-working-editor.spec.js'=3
Reject {Assert-FocusedPreparedProfile $editorPlan $editor} 'Reduced editor whole-file selection accepted.'
Reject {Get-FocusedSelectionProfile 'EDITOR4-V1'} 'Nonexact editor profile accepted.'
Check ($successor.fullCases -eq 666 -and $successor.fullFiles -eq 163 -and $successor.selectedCases -eq 66 -and $successor.caseCounts.Count -eq 16) 'Successor repairs profile census changed.'
Check ((($successor.caseCounts.Values|Measure-Object -Sum).Sum) -eq 66) 'Successor file sum changed.'
Check ($successor.caseCounts['chromosome-popup.spec.js'] -eq 15 -and $successor.caseCounts['v4-saved-annotation-card-presentation.spec.js'] -eq 2) 'Successor new native coverage missing.'
Check ($repairs.caseCounts['chromosome-popup.spec.js'] -eq 11 -and !$repairs.caseCounts.Contains('v4-saved-annotation-card-presentation.spec.js')) 'Successor mutated historical repairs profile.'
Assert-FocusedPreparedProfile (New-Plan $successor) $successor;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $repairs) $successor} 'Old repairs plan accepted as successor.'
Reject {Assert-FocusedPreparedProfile (New-Plan $successor) $repairs} 'Successor plan accepted as historical repairs.'
Reject {Assert-FocusedPreparedProfile (New-Plan $successor $true) $successor} 'Legacy successor plan accepted.'
foreach($expectedHash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'repairs66-v1' $expectedHash ('a'*64)} 'Missing, malformed or wrong successor hash accepted.'}
Assert-FocusedPlanHash 'repairs66-v1' ('a'*64) ('A'*64);$checks++
$reduced=New-Plan $successor;$reduced.expectedDiscovery.caseCounts.'v4-saved-annotation-card-presentation.spec.js'=1
Reject {Assert-FocusedPreparedProfile $reduced $successor} 'Reduced successor card scope accepted.'
Check ($repairs.fullCases -eq 660 -and $repairs.fullFiles -eq 162 -and $repairs.selectedCases -eq 60 -and $repairs.caseCounts.Count -eq 15) 'Repairs profile census changed.'
Check ((($repairs.caseCounts.Values|Measure-Object -Sum).Sum) -eq 60) 'Repairs profile file sum changed.'
Assert-FocusedPreparedProfile (New-Plan $repairs) $repairs;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $repairs $true) $repairs} 'Unprofiled repairs plan accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $interaction) $repairs} 'Historical interaction plan accepted as repairs.'
Reject {Assert-FocusedPreparedProfile (New-Plan $repairs) $interaction} 'Repairs plan accepted as interaction.'
$badRepairs=New-Plan $repairs;$badRepairs.expectedDiscovery.caseCounts.'chromosome-popup.spec.js'=10
Reject {Assert-FocusedPreparedProfile $badRepairs $repairs} 'Reduced popup scope accepted.'
Assert-FocusedPlanHash 'repairs60-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'repairs60-v1' '' ('a'*64)} 'Missing repair hash accepted.'
Reject {Assert-FocusedPlanHash 'repairs60-v1' ('a'*63) ('a'*64)} 'Malformed repair hash accepted.'
Reject {Assert-FocusedPlanHash 'repairs60-v1' ('b'*64) ('a'*64)} 'Wrong repair hash accepted.'
Assert-FocusedPlanHash 'original16-v1' '' '';$checks++
Check ((Get-FocusedSelectionProfile 'interaction30-v1').caseCounts.Count -eq 9) 'Repairs mutated historical profile.'
Check ($interaction.fullCases -eq 590 -and $interaction.fullFiles -eq 146 -and $interaction.selectedCases -eq 30 -and $interaction.caseCounts.Count -eq 9) 'Interaction profile changed.'
Check ($interaction.caseCounts['v4-cross-level-highlight.spec.js'] -eq 4) 'Cross-level highlight scope changed.'
foreach($file in $ownership.caseCounts.Keys){Check ($interaction.caseCounts[$file] -eq $ownership.caseCounts[$file]) "Interaction scope lost original ownership case: $file"}
Assert-FocusedPreparedProfile (New-Plan $interaction) $interaction;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $ownership) $interaction} 'Ownership plan accepted as interaction scope.'
Reject {Assert-FocusedPreparedProfile (New-Plan $interaction) $ownership} 'Interaction plan accepted as ownership scope.'
Reject {Assert-FocusedPreparedProfile (New-Plan $interaction $true) $interaction} 'Unprofiled interaction scope accepted.'
Check ($ownership.caseCounts.Count -eq 8) 'New profile mutated historical ownership profile.'
Check ($ownership.fullCases -eq 586 -and $ownership.fullFiles -eq 145 -and $ownership.selectedCases -eq 26 -and $ownership.caseCounts.Count -eq 8) 'Ownership profile changed.'
Check ((($ownership.caseCounts.Values|Measure-Object -Sum).Sum) -eq 26) 'Ownership file counts do not sum to selection.'
Assert-FocusedPreparedProfile (New-Plan $ownership) $ownership;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $ownership $true) $ownership} 'Unprofiled ownership plan accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $ui) $ownership} 'UI plan accepted as ownership scope.'
Reject {Assert-FocusedPreparedProfile (New-Plan $ownership) $ui} 'Ownership plan accepted as UI scope.'
Check ($old.fullCases -eq 538 -and $old.fullFiles -eq 128 -and $old.selectedCases -eq 16 -and $old.caseCounts.Count -eq 5) 'Original profile changed.'
Check ($new.fullCases -eq 544 -and $new.fullFiles -eq 130 -and $new.selectedCases -eq 28 -and $new.caseCounts.Count -eq 8) 'Successor profile changed.'
Check ($new.caseCounts['v4-annotation-endpoint-drafts.spec.js'] -eq 2 -and $new.caseCounts['v4-annotation-endpoint-surfaces.spec.js'] -eq 4 -and $new.caseCounts['v4-annotation-interval-edit.spec.js'] -eq 6) 'Endpoint and original interval files changed.'
Check ($ui.fullCases -eq 550 -and $ui.fullFiles -eq 133 -and $ui.selectedCases -eq 34 -and $ui.caseCounts.Count -eq 11) 'UI successor profile changed.'
Check ($ui.caseCounts['v4-annotation-inspection.spec.js'] -eq 2 -and $ui.caseCounts['v4-annotation-filter-focus.spec.js'] -eq 2 -and $ui.caseCounts['v4-modal-focus.spec.js'] -eq 2) 'UI successor additions changed.'
foreach($file in $new.caseCounts.Keys){Check ($ui.caseCounts[$file] -eq $new.caseCounts[$file]) "UI successor lost original endpoint scope: $file"}
Reject {Get-FocusedSelectionProfile 'endpoint18-v1'} 'Unknown profile accepted.'
Reject {Get-FocusedSelectionProfile 'endpoint22-v1'} 'Superseded unexecuted profile accepted.'
Reject {Get-FocusedSelectionProfile 'ORIGINAL16-V1'} 'Nonexact profile accepted.'
Assert-FocusedPreparedProfile (New-Plan $old) $old;$checks++
Assert-FocusedPreparedProfile (New-Plan $old $true) $old;$checks++
Assert-FocusedPreparedProfile (New-Plan $new) $new;$checks++
Assert-FocusedPreparedProfile (New-Plan $ui) $ui;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $ui $true) $ui} 'Unprofiled UI successor accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $new) $ui} 'Endpoint plan accepted as UI successor.'
Reject {Assert-FocusedPreparedProfile (New-Plan $ui) $new} 'UI successor accepted as original endpoint plan.'
$uiPlan=New-Plan $ui;$uiPlan.expectedDiscovery.caseCounts.'v4-modal-focus.spec.js'=1
Reject {Assert-FocusedPreparedProfile $uiPlan $ui} 'Reduced modal scope accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $new $true) $new} 'Unprofiled successor accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $old) $new} 'Cross-profile plan accepted.'
foreach($field in @('selectionProfile','expectedDiscovery')){
 $plan=New-Plan $new;$plan.PSObject.Properties.Remove($field)
 Reject {Assert-FocusedPreparedProfile $plan $new} "Partial profile accepted: $field"
}
foreach($field in @('fullCases','fullFiles','selectedCases')){
 $plan=New-Plan $new;$plan.expectedDiscovery.$field++
 Reject {Assert-FocusedPreparedProfile $plan $new} "Changed expected count accepted: $field"
}
foreach($field in @('fullCases','fullFiles')){
 $plan=New-Plan $new;$plan.$field++
 Reject {Assert-FocusedPreparedProfile $plan $new} "Changed actual count accepted: $field"
}
$plan=New-Plan $new;$plan.selected=@($plan.selected|Select-Object -Skip 1)
Reject {Assert-FocusedPreparedProfile $plan $new} 'Missing selected case accepted.'
$plan=New-Plan $new;$plan.caseFiles[0]='e2e/unreviewed.spec.js'
Reject {Assert-FocusedPreparedProfile $plan $new} 'Changed case file accepted.'
$plan=New-Plan $new;$plan.caseFiles+=@($plan.caseFiles[0])
Reject {Assert-FocusedPreparedProfile $plan $new} 'Duplicate case file accepted.'
$plan=New-Plan $new;$plan.expectedDiscovery.caseCounts.'v4-annotation-endpoint-drafts.spec.js'=3
Reject {Assert-FocusedPreparedProfile $plan $new} 'Changed file count accepted.'
$plan=New-Plan $new;$plan.expectedDiscovery.caseCounts|Add-Member -NotePropertyName 'unreviewed.spec.js' -NotePropertyValue 0
Reject {Assert-FocusedPreparedProfile $plan $new} 'Extra expected file accepted.'
Assert-FocusedRepositoryRoot 'C:\checkout\isolated\' 'c:/checkout/isolated';$checks++
Reject {Assert-FocusedRepositoryRoot 'C:\checkout\isolated\e2e' 'C:\checkout\isolated'} 'Nested checkout path accepted.'
Reject {Assert-FocusedRepositoryRoot 'C:\checkout\isolated' 'C:\checkout\other'} 'Different git root accepted.'
Reject {Assert-FocusedRepositoryRoot '' 'C:\checkout'} 'Missing repository identity accepted.'
$completionCounts=[ordered]@{'v4-annotation-tombstone-restore.spec.js'=2;'v4-generation-lost-ack.spec.js'=2;'v4-orf-candidate-disclosure.spec.js'=2;'v4-mixed-resource-recovery.spec.js'=1;'v4-resolved-annotation-undo.spec.js'=2;'v4-project-annotation-manager-browse.spec.js'=2;'v4-training-history.spec.js'=2;'v4-evidence-retrieval-controls.spec.js'=2}
foreach($profileName in @('completion15-v1','completion-performance1-v1')){
 $completion=Get-FocusedSelectionProfile $profileName
 $expectedCounts=if($profileName -ceq 'completion15-v1'){$completionCounts}else{[ordered]@{'v4-browser-benchmark.spec.js'=1}}
 $expectedCases=if($profileName -ceq 'completion15-v1'){15}else{1}
 Check ($completion.fullCases -eq 689 -and $completion.fullFiles -eq 171 -and $completion.selectedCases -eq $expectedCases) 'Completion census changed.'
 Check (@(Compare-Object @($expectedCounts.Keys) @($completion.caseCounts.Keys) -CaseSensitive).Count -eq 0) 'Completion whole-file set changed.'
 foreach($file in $expectedCounts.Keys){Check ($completion.caseCounts[$file] -eq $expectedCounts[$file]) "Completion whole-file count changed: $file"}
 Check ((($completion.caseCounts.Values|Measure-Object -Sum).Sum) -eq $expectedCases) 'Completion selection sum changed.'
 Assert-FocusedPreparedProfile (New-Plan $completion) $completion;$checks++
 Reject {Assert-FocusedPreparedProfile (New-Plan $completion $true) $completion} 'Unprofiled completion plan accepted.'
 Reject {Assert-FocusedPreparedProfile (New-Plan $regression) $completion} 'Historical profile accepted as completion.'
 foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash $profileName $hash ('a'*64)} 'Missing, malformed or wrong completion pin accepted.'}
 Assert-FocusedPlanHash $profileName ('a'*64) ('A'*64);$checks++
 Reject {Assert-FocusedPlanHash $profileName ('a'*64) ('a'*63)} 'Malformed actual completion hash accepted.'
 $changed=New-Plan $completion;$changed.fullCases--
 Reject {Assert-FocusedPreparedProfile $changed $completion} 'Changed completion full census accepted.'
 $changed=New-Plan $completion;$changed.caseFiles[0]='e2e/unreviewed.spec.js'
 Reject {Assert-FocusedPreparedProfile $changed $completion} 'Changed completion whole-file scope accepted.'
 Reject {Get-FocusedSelectionProfile $profileName.ToUpperInvariant()} 'Nonexact completion profile accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan (Get-FocusedSelectionProfile 'completion15-v1')) (Get-FocusedSelectionProfile 'completion-performance1-v1')} 'Completion functional plan accepted as performance.'
# Inspect the parameter declaration and preflight guard without invoking launcher IO.
$source=$ast.Extent.Text
Check ($source.Contains("[string]`$RepositoryPath='C:\Safe Room\Code\BioLens Example'")) 'Default repository changed.'
Check ($ast.ParamBlock.Extent.Text.Contains("[string]`$PythonExecutable='C:\Safe Room\Code\BioLens Example\.venv\Scripts\python.exe'")) 'Explicit original-root Python default changed.'
Check ($source.IndexOf('Get-Item -LiteralPath $PythonExecutable') -lt $source.IndexOf("`$capture=Join-Path")) 'Python prerequisite is not checked before capture setup.'
Check ($source.Contains('$env:BIOLENS_PYTHON=$validatedPython')) 'Runtime Python does not use the validated explicit executable.'
Check (!$source.Contains("`$env:BIOLENS_PYTHON=Join-Path `$repo '.venv/Scripts/python.exe'")) 'Isolated checkout implicitly requires a duplicate Python environment.'
Check ($source.Contains("'preparation-error.json'") -and $source.Contains("'browser-execution-error.json'")) 'Original execution exception receipts missing.'
Check ($source.Contains('message=$executionError.Exception.ToString();position=$executionError.InvocationInfo.PositionMessage;stack=$executionError.ScriptStackTrace')) 'Original exception fields not retained.'
Check ($source.Contains('if($PrepareOnly -and $result -ne 0 -and !$executionFailed)')) 'Cleanup failure can mask the original execution exception.'
Check ($source.Contains("`$phase=if(`$PrepareOnly){'preparation'}else{'browser'}")) 'Preparation ownership receipt missing.'
Check ($source.Contains("`$receiptName=if(`$PrepareOnly){'preparation-process-observations.json'}else{'owned-process-observations.json'}")) 'Preparation and browser receipts must not collide or overwrite each other.'
Check ($source.Contains('remainingOwned=$remainingOwned') -and $source.Contains('if($remainingOwned.Count){$result=1;')) 'Surviving exactly-owned processes not reported as failure.'
Check ($source.Contains("if(Test-Path -LiteralPath `$receiptPath){throw 'Ownership receipt already exists; never overwrite.'}")) 'Ownership evidence can be overwritten.'
foreach($name in @('completion15-v1','completion-performance1-v1','generation-recovery17-v1','computation-intent21-v1','exact-gesture23-v1','visible-contact34-v1','visible-contact64-v1','visible-contact66-v1','visible-contact69-v1','compact-recovery71-v1','af-intent73-v1','viewport-note82-v1','stationary-tooltip2-v1','dense-annotations2-v1','exon-overflow2-v1','annotation-exon4-v1','readable-annotation-exon8-v1','transcript-context2-v1','structure-residue2-v1','feature-inventory6-v1','transcript-context2-v2','variant-changes2-v1','transcript-context2-v3','transcript-variant-recovery10-v1','variant-working-pending6-v1','working-af3-recovery4-v1','af3-atlas-recovery4-v1','af3-atlas-detail6-v1','workflow-core102-v1')){
 Check ($ast.ParamBlock.Extent.Text.Contains("'$name'")) 'Completion profile missing from parameter validation.'
 Check ($source.Contains("'regression18-v1','completion15-v1','completion-performance1-v1','generation-recovery17-v1','computation-intent21-v1','exact-gesture23-v1','visible-contact34-v1','visible-contact64-v1','visible-contact66-v1','visible-contact69-v1','compact-recovery71-v1','af-intent73-v1','viewport-note82-v1','stationary-tooltip2-v1','dense-annotations2-v1','exon-overflow2-v1','annotation-exon4-v1','readable-annotation-exon8-v1','transcript-context2-v1','structure-residue2-v1','feature-inventory6-v1','transcript-context2-v2','variant-changes2-v1','transcript-context2-v3','transcript-variant-recovery10-v1','variant-working-pending6-v1','working-af3-recovery4-v1','af3-atlas-recovery4-v1','af3-atlas-detail6-v1','workflow-core102-v1') -and `$ExpectedPlanSha256")) 'Completion prepared preflight pin guard missing.'
}
 $recovery=Get-FocusedSelectionProfile 'generation-recovery17-v1'
 Check ($recovery.fullCases -eq 691 -and $recovery.fullFiles -eq 172 -and $recovery.selectedCases -eq 17 -and $recovery.caseCounts.Count -eq 9) 'Recovery profile census changed.'
 Check ($recovery.caseCounts['v4-generation-recovery-archive.spec.js'] -eq 2 -and (($recovery.caseCounts.Values|Measure-Object -Sum).Sum) -eq 17) 'Recovery archive whole-file count changed.'
 foreach($file in $completionCounts.Keys){Check ($recovery.caseCounts[$file] -eq $completionCounts[$file]) "Recovery profile lost original completion scope: $file"}
 $originalCompletion=Get-FocusedSelectionProfile 'completion15-v1'
 Check ($originalCompletion.fullCases -eq 689 -and $originalCompletion.fullFiles -eq 171 -and $originalCompletion.selectedCases -eq 15 -and $originalCompletion.caseCounts.Count -eq 8) 'Recovery mutated historical completion profile.'
 Assert-FocusedPreparedProfile (New-Plan $recovery) $recovery;$checks++
 Reject {Get-FocusedSelectionProfile 'GENERATION-RECOVERY17-V1'} 'Nonexact recovery profile accepted.'
 Reject {Assert-FocusedPreparedProfile (New-Plan $recovery $true) $recovery} 'Unprofiled recovery plan accepted.'
 Reject {Assert-FocusedPreparedProfile (New-Plan $originalCompletion) $recovery} 'Old completion plan accepted as recovery.'
 Reject {Assert-FocusedPreparedProfile (New-Plan $recovery) $originalCompletion} 'Recovery plan accepted as old completion.'
 foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'generation-recovery17-v1' $hash ('a'*64)} 'Missing, malformed or wrong recovery pin accepted.'}
 Assert-FocusedPlanHash 'generation-recovery17-v1' ('a'*64) ('A'*64);$checks++
 Reject {Assert-FocusedPlanHash 'generation-recovery17-v1' ('a'*64) ('a'*63)} 'Malformed actual recovery hash accepted.'
 $changed=New-Plan $recovery;$changed.expectedDiscovery.caseCounts.'v4-generation-recovery-archive.spec.js'=1
 Reject {Assert-FocusedPreparedProfile $changed $recovery} 'Reduced recovery archive file scope accepted.'
 $changed=New-Plan $recovery;$changed.fullCases=689
 Reject {Assert-FocusedPreparedProfile $changed $recovery} 'Old full census accepted for recovery.'
$intent=Get-FocusedSelectionProfile 'computation-intent21-v1'
Check ($intent.fullCases -eq 695 -and $intent.fullFiles -eq 173 -and $intent.selectedCases -eq 21 -and $intent.caseCounts.Count -eq 10) 'Computation intent census changed.'
Check ($intent.caseCounts['v4-computation-completion-intent.spec.js'] -eq 4 -and (($intent.caseCounts.Values|Measure-Object -Sum).Sum) -eq 21) 'Computation intent whole-file count changed.'
foreach($file in $recovery.caseCounts.Keys){Check ($intent.caseCounts[$file] -eq $recovery.caseCounts[$file]) "Computation intent lost original recovery scope: $file"}
Check ((Get-FocusedSelectionProfile 'generation-recovery17-v1').caseCounts.Count -eq 9) 'Computation intent mutated historical recovery profile.'
Assert-FocusedPreparedProfile (New-Plan $intent) $intent;$checks++
Reject {Get-FocusedSelectionProfile 'COMPUTATION-INTENT21-V1'} 'Nonexact computation profile accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $intent $true) $intent} 'Unprofiled computation plan accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $recovery) $intent} 'Recovery plan accepted as computation intent.'
Reject {Assert-FocusedPreparedProfile (New-Plan $intent) $recovery} 'Computation plan accepted as historical recovery.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'computation-intent21-v1' $hash ('a'*64)} 'Missing, malformed or wrong computation pin accepted.'}
Assert-FocusedPlanHash 'computation-intent21-v1' ('a'*64) ('A'*64);$checks++
$changed=New-Plan $intent;$changed.expectedDiscovery.caseCounts.'v4-computation-completion-intent.spec.js'=3
Reject {Assert-FocusedPreparedProfile $changed $intent} 'Reduced computation intent whole-file scope accepted.'
$changed=New-Plan $intent;$changed.fullFiles=172
Reject {Assert-FocusedPreparedProfile $changed $intent} 'Old full file census accepted for computation intent.'
$gesture=Get-FocusedSelectionProfile 'exact-gesture23-v1'
Check ($gesture.fullCases -eq 695 -and $gesture.fullFiles -eq 173 -and $gesture.selectedCases -eq 23 -and $gesture.caseCounts.Count -eq 11) 'Exact gesture census changed.'
Check ($gesture.caseCounts['v4-cross-geometry-selection.spec.js'] -eq 2 -and (($gesture.caseCounts.Values|Measure-Object -Sum).Sum) -eq 23) 'Exact gesture whole-file count changed.'
foreach($file in $intent.caseCounts.Keys){Check ($gesture.caseCounts[$file] -eq $intent.caseCounts[$file]) "Exact gesture lost inherited scope: $file"}
Check ((Get-FocusedSelectionProfile 'computation-intent21-v1').caseCounts.Count -eq 10) 'Exact gesture mutated historical computation profile.'
Assert-FocusedPreparedProfile (New-Plan $gesture) $gesture;$checks++
Reject {Get-FocusedSelectionProfile 'EXACT-GESTURE23-V1'} 'Nonexact gesture profile accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $gesture $true) $gesture} 'Unprofiled gesture plan accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $intent) $gesture} 'Old computation plan accepted as exact gesture.'
Reject {Assert-FocusedPreparedProfile (New-Plan $gesture) $intent} 'Gesture plan accepted as old computation.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'exact-gesture23-v1' $hash ('a'*64)} 'Missing, malformed or wrong gesture pin accepted.'}
Assert-FocusedPlanHash 'exact-gesture23-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'exact-gesture23-v1' ('a'*64) ('a'*63)} 'Malformed actual gesture pin accepted.'
$changed=New-Plan $gesture;$changed.expectedDiscovery.caseCounts.'v4-cross-geometry-selection.spec.js'=1
Reject {Assert-FocusedPreparedProfile $changed $gesture} 'Reduced exact gesture whole-file scope accepted.'
$changed=New-Plan $gesture;$changed.fullFiles=172
Reject {Assert-FocusedPreparedProfile $changed $gesture} 'Wrong full file census accepted for exact gesture.'
$contact=Get-FocusedSelectionProfile 'visible-contact34-v1'
Check ($contact.fullCases -eq 695 -and $contact.fullFiles -eq 173 -and $contact.selectedCases -eq 34 -and $contact.caseCounts.Count -eq 13) 'Visible contact census changed.'
Check ($contact.caseCounts['helix-highlights.spec.js'] -eq 3 -and $contact.caseCounts['spec2-immersive.spec.js'] -eq 8 -and (($contact.caseCounts.Values|Measure-Object -Sum).Sum) -eq 34) 'Visible contact whole-file counts changed.'
foreach($file in $gesture.caseCounts.Keys){Check ($contact.caseCounts[$file] -eq $gesture.caseCounts[$file]) "Visible contact lost inherited scope: $file"}
Check ((Get-FocusedSelectionProfile 'exact-gesture23-v1').caseCounts.Count -eq 11) 'Visible contact mutated historical gesture profile.'
Check ((Get-FocusedSelectionProfile 'ui34-v1').fullCases -eq 550 -and (Get-FocusedSelectionProfile 'ui34-v1').fullFiles -eq 133) 'Visible contact mutated legacy UI census.'
Assert-FocusedPreparedProfile (New-Plan $contact) $contact;$checks++
Reject {Get-FocusedSelectionProfile 'VISIBLE-CONTACT34-V1'} 'Nonexact contact profile accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $contact $true) $contact} 'Unprofiled contact plan accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $gesture) $contact} 'Gesture plan accepted as contact.'
Reject {Assert-FocusedPreparedProfile (New-Plan $contact) $gesture} 'Contact plan accepted as gesture.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'visible-contact34-v1' $hash ('a'*64)} 'Missing, malformed or wrong contact pin accepted.'}
Assert-FocusedPlanHash 'visible-contact34-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'visible-contact34-v1' ('a'*64) ('a'*63)} 'Malformed actual contact pin accepted.'
foreach($file in @('helix-highlights.spec.js','spec2-immersive.spec.js')){$changed=New-Plan $contact;$changed.expectedDiscovery.caseCounts.$file--;Reject {Assert-FocusedPreparedProfile $changed $contact} 'Reduced contact whole-file scope accepted.'}
$changed=New-Plan $contact;$changed.fullFiles=172;Reject {Assert-FocusedPreparedProfile $changed $contact} 'Wrong full contact file census accepted.'
$matrix=Get-FocusedSelectionProfile 'visible-contact64-v1'
Check ($matrix.fullCases -eq 695 -and $matrix.fullFiles -eq 173 -and $matrix.selectedCases -eq 64 -and $matrix.caseCounts.Count -eq 14) 'Visible matrix census changed.'
Check ($matrix.caseCounts['v4-gesture-matrix.spec.js'] -eq 30 -and (($matrix.caseCounts.Values|Measure-Object -Sum).Sum) -eq 64) 'Visible matrix whole-file count changed.'
foreach($file in $contact.caseCounts.Keys){Check ($matrix.caseCounts[$file] -eq $contact.caseCounts[$file]) "Visible matrix lost inherited scope: $file"}
Check ((Get-FocusedSelectionProfile 'visible-contact34-v1').caseCounts.Count -eq 13 -and (Get-FocusedSelectionProfile 'visible-contact34-v1').selectedCases -eq 34) 'Visible matrix mutated historical contact profile.'
Assert-FocusedPreparedProfile (New-Plan $matrix) $matrix;$checks++
Reject {Get-FocusedSelectionProfile 'VISIBLE-CONTACT64-V1'} 'Nonexact matrix profile accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $matrix $true) $matrix} 'Unprofiled matrix plan accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $contact) $matrix} 'Contact34 plan accepted as matrix64.'
Reject {Assert-FocusedPreparedProfile (New-Plan $matrix) $contact} 'Matrix64 plan accepted as contact34.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'visible-contact64-v1' $hash ('a'*64)} 'Missing, malformed or wrong matrix pin accepted.'}
Assert-FocusedPlanHash 'visible-contact64-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'visible-contact64-v1' ('a'*64) ('a'*63)} 'Malformed actual matrix pin accepted.'
$changed=New-Plan $matrix;$changed.expectedDiscovery.caseCounts.'v4-gesture-matrix.spec.js'=29;Reject {Assert-FocusedPreparedProfile $changed $matrix} 'Reduced matrix whole-file scope accepted.'
$changed=New-Plan $matrix;$changed.fullFiles=172;Reject {Assert-FocusedPreparedProfile $changed $matrix} 'Wrong full matrix file census accepted.'
$invocation=Get-FocusedSelectionProfile 'visible-contact66-v1'
Check ($invocation.fullCases -eq 695 -and $invocation.fullFiles -eq 173 -and $invocation.selectedCases -eq 66 -and $invocation.caseCounts.Count -eq 15) 'Visible invocation census changed.'
Check ($invocation.caseCounts['v4-optimization-invocation-race.spec.js'] -eq 2 -and (($invocation.caseCounts.Values|Measure-Object -Sum).Sum) -eq 66) 'Visible invocation whole-file count changed.'
foreach($file in $matrix.caseCounts.Keys){Check ($invocation.caseCounts[$file] -eq $matrix.caseCounts[$file]) "Visible invocation lost inherited scope: $file"}
Check ((Get-FocusedSelectionProfile 'visible-contact64-v1').caseCounts.Count -eq 14 -and (Get-FocusedSelectionProfile 'visible-contact64-v1').selectedCases -eq 64) 'Visible invocation mutated contact64.'
Check ((Get-FocusedSelectionProfile 'repairs66-v1').fullCases -eq 666 -and (Get-FocusedSelectionProfile 'repairs66-v1').fullFiles -eq 163) 'Visible invocation mutated historical repairs66.'
Assert-FocusedPreparedProfile (New-Plan $invocation) $invocation;$checks++
Reject {Get-FocusedSelectionProfile 'VISIBLE-CONTACT66-V1'} 'Nonexact invocation profile accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $invocation $true) $invocation} 'Unprofiled invocation plan accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $matrix) $invocation} 'Contact64 accepted as invocation66.'
Reject {Assert-FocusedPreparedProfile (New-Plan $invocation) $matrix} 'Invocation66 accepted as contact64.'
Reject {Assert-FocusedPreparedProfile (New-Plan (Get-FocusedSelectionProfile 'repairs66-v1')) $invocation} 'Historical repairs66 accepted as invocation66.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'visible-contact66-v1' $hash ('a'*64)} 'Missing, malformed or wrong invocation pin accepted.'}
Assert-FocusedPlanHash 'visible-contact66-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'visible-contact66-v1' ('a'*64) ('a'*63)} 'Malformed actual invocation pin accepted.'
$changed=New-Plan $invocation;$changed.expectedDiscovery.caseCounts.'v4-optimization-invocation-race.spec.js'=1;Reject {Assert-FocusedPreparedProfile $changed $invocation} 'Reduced invocation whole-file scope accepted.'
$changed=New-Plan $invocation;$changed.fullFiles=172;Reject {Assert-FocusedPreparedProfile $changed $invocation} 'Wrong full invocation file census accepted.'
$touch=Get-FocusedSelectionProfile 'visible-contact69-v1'
Check ($touch.fullCases -eq 695 -and $touch.fullFiles -eq 173 -and $touch.selectedCases -eq 69 -and $touch.caseCounts.Count -eq 16) 'Visible touch census changed.'
Check ($touch.caseCounts['v4-touch-pinch-continuity.spec.js'] -eq 3 -and (($touch.caseCounts.Values|Measure-Object -Sum).Sum) -eq 69) 'Visible touch whole-file count changed.'
foreach($file in $invocation.caseCounts.Keys){Check ($touch.caseCounts[$file] -eq $invocation.caseCounts[$file]) "Visible touch lost inherited scope: $file"}
Check ((Get-FocusedSelectionProfile 'visible-contact66-v1').caseCounts.Count -eq 15 -and (Get-FocusedSelectionProfile 'visible-contact66-v1').selectedCases -eq 66) 'Visible touch mutated contact66.'
Assert-FocusedPreparedProfile (New-Plan $touch) $touch;$checks++
Reject {Get-FocusedSelectionProfile 'VISIBLE-CONTACT69-V1'} 'Nonexact touch profile accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $touch $true) $touch} 'Unprofiled touch plan accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $invocation) $touch} 'Contact66 accepted as touch69.'
Reject {Assert-FocusedPreparedProfile (New-Plan $touch) $invocation} 'Touch69 accepted as contact66.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'visible-contact69-v1' $hash ('a'*64)} 'Missing, malformed or wrong touch pin accepted.'}
Assert-FocusedPlanHash 'visible-contact69-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'visible-contact69-v1' ('a'*64) ('a'*63)} 'Malformed actual touch pin accepted.'
$changed=New-Plan $touch;$changed.expectedDiscovery.caseCounts.'v4-touch-pinch-continuity.spec.js'=2;Reject {Assert-FocusedPreparedProfile $changed $touch} 'Reduced touch whole-file scope accepted.'
$changed=New-Plan $touch;$changed.fullFiles=172;Reject {Assert-FocusedPreparedProfile $changed $touch} 'Wrong full touch file census accepted.'
$compact=Get-FocusedSelectionProfile 'compact-recovery71-v1'
Check ($compact.fullCases -eq 697 -and $compact.fullFiles -eq 174 -and $compact.selectedCases -eq 71 -and $compact.caseCounts.Count -eq 17) 'Compact recovery census changed.'
Check ($compact.caseCounts['v4-compact-source-recovery.spec.js'] -eq 2) 'Compact layout coverage missing.'
foreach($file in $touch.caseCounts.Keys){Check ($compact.caseCounts[$file] -eq $touch.caseCounts[$file]) "Compact successor lost inherited case: $file"}
Check ($touch.fullCases -eq 695 -and $touch.fullFiles -eq 173 -and $touch.selectedCases -eq 69 -and !$touch.caseCounts.Contains('v4-compact-source-recovery.spec.js')) 'Compact successor mutated historical scope.'
Assert-FocusedPreparedProfile (New-Plan $compact) $compact;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $touch) $compact} 'Historical touch plan accepted as compact successor.'
Reject {Assert-FocusedPreparedProfile (New-Plan $compact) $touch} 'Compact successor accepted as historical touch.'
Reject {Assert-FocusedPreparedProfile (New-Plan $compact $true) $compact} 'Unprofiled compact successor accepted.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'compact-recovery71-v1' $hash ('a'*64)} 'Missing, malformed or wrong compact pin accepted.'}
Assert-FocusedPlanHash 'compact-recovery71-v1' ('a'*64) ('A'*64);$checks++
$compactPlan=New-Plan $compact;$compactPlan.expectedDiscovery.caseCounts.'v4-compact-source-recovery.spec.js'=1
Reject {Assert-FocusedPreparedProfile $compactPlan $compact} 'Reduced compact whole-file selection accepted.'
Reject {Get-FocusedSelectionProfile 'COMPACT-RECOVERY71-V1'} 'Nonexact compact profile accepted.'
$af=Get-FocusedSelectionProfile 'af-intent73-v1'
Check ($af.fullCases -eq 699 -and $af.fullFiles -eq 175 -and $af.selectedCases -eq 73 -and $af.caseCounts.Count -eq 18) 'AF intent census changed.'
Check ($af.caseCounts['v4-alphafold-manual-intent.spec.js'] -eq 2 -and (($af.caseCounts.Values|Measure-Object -Sum).Sum) -eq 73) 'AF intent whole-file count changed.'
foreach($file in $compact.caseCounts.Keys){Check ($af.caseCounts[$file] -eq $compact.caseCounts[$file]) "AF intent lost inherited case: $file"}
$oldCompact=Get-FocusedSelectionProfile 'compact-recovery71-v1'
Check ($oldCompact.fullCases -eq 697 -and $oldCompact.fullFiles -eq 174 -and $oldCompact.selectedCases -eq 71 -and $oldCompact.caseCounts.Count -eq 17 -and !$oldCompact.caseCounts.Contains('v4-alphafold-manual-intent.spec.js')) 'AF intent mutated historical compact scope.'
Assert-FocusedPreparedProfile (New-Plan $af) $af;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $compact) $af} 'Compact plan accepted as AF intent.'
Reject {Assert-FocusedPreparedProfile (New-Plan $af) $compact} 'AF intent plan accepted as compact.'
Reject {Assert-FocusedPreparedProfile (New-Plan $af $true) $af} 'Unprofiled AF intent plan accepted.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'af-intent73-v1' $hash ('a'*64)} 'Missing, malformed or wrong AF intent pin accepted.'}
Assert-FocusedPlanHash 'af-intent73-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'af-intent73-v1' ('a'*64) ('a'*63)} 'Malformed actual AF intent pin accepted.'
$afPlan=New-Plan $af;$afPlan.expectedDiscovery.caseCounts.'v4-alphafold-manual-intent.spec.js'=1
Reject {Assert-FocusedPreparedProfile $afPlan $af} 'Reduced AF intent whole-file selection accepted.'
$afPlan=New-Plan $af;$afPlan.fullFiles=174
Reject {Assert-FocusedPreparedProfile $afPlan $af} 'Wrong AF intent full census accepted.'
Reject {Get-FocusedSelectionProfile 'AF-INTENT73-V1'} 'Nonexact AF intent profile accepted.'
$viewport=Get-FocusedSelectionProfile 'viewport-note82-v1'
Check ($viewport.fullCases -eq 699 -and $viewport.fullFiles -eq 175 -and $viewport.selectedCases -eq 82 -and $viewport.caseCounts.Count -eq 21) 'Viewport note census changed.'
Check ((($viewport.caseCounts.Values|Measure-Object -Sum).Sum) -eq 82) 'Viewport note selected case sum changed.'
foreach($file in $af.caseCounts.Keys){Check ($viewport.caseCounts[$file] -eq $af.caseCounts[$file]) "Viewport note lost inherited case: $file"}
$addedViewport=[ordered]@{'v4-viewport-note-edge-preparation.spec.js'=4;'freeform-annotations.spec.js'=1;'v4-gesture-cancellation.spec.js'=4}
foreach($file in $addedViewport.Keys){Check ($viewport.caseCounts[$file] -eq $addedViewport[$file]) "Viewport note whole-file count changed: $file"}
$oldAf=Get-FocusedSelectionProfile 'af-intent73-v1'
Check ($oldAf.fullCases -eq 699 -and $oldAf.fullFiles -eq 175 -and $oldAf.selectedCases -eq 73 -and $oldAf.caseCounts.Count -eq 18) 'Viewport note mutated historical AF scope.'
foreach($file in $addedViewport.Keys){Check (!$oldAf.caseCounts.Contains($file)) "Viewport note mutated historical AF files: $file"}
Assert-FocusedPreparedProfile (New-Plan $viewport) $viewport;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $af) $viewport} 'Old AF plan accepted as viewport note.'
Reject {Assert-FocusedPreparedProfile (New-Plan $viewport) $af} 'Viewport note plan accepted as old AF.'
Reject {Assert-FocusedPreparedProfile (New-Plan $viewport $true) $viewport} 'Unprofiled viewport note plan accepted.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'viewport-note82-v1' $hash ('a'*64)} 'Missing, malformed or wrong viewport pin accepted.'}
Assert-FocusedPlanHash 'viewport-note82-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'viewport-note82-v1' ('a'*64) ('a'*63)} 'Malformed actual viewport pin accepted.'
foreach($file in $addedViewport.Keys){$viewportPlan=New-Plan $viewport;$viewportPlan.expectedDiscovery.caseCounts.$file=$addedViewport[$file]-1;Reject {Assert-FocusedPreparedProfile $viewportPlan $viewport} "Reduced viewport whole-file selection accepted: $file"}
$viewportPlan=New-Plan $viewport;$viewportPlan.expectedDiscovery.caseCounts|Add-Member -NotePropertyName 'extra.spec.js' -NotePropertyValue 1
Reject {Assert-FocusedPreparedProfile $viewportPlan $viewport} 'Extra viewport whole-file selection accepted.'
$viewportPlan=New-Plan $viewport;$viewportPlan.fullFiles=174
Reject {Assert-FocusedPreparedProfile $viewportPlan $viewport} 'Wrong viewport full census accepted.'
Reject {Get-FocusedSelectionProfile 'VIEWPORT-NOTE82-V1'} 'Nonexact viewport profile accepted.'
Reject {Get-FocusedSelectionProfile 'viewport-note81-v1'} 'Invalid miscounted viewport81 draft accepted.'
$tooltip=Get-FocusedSelectionProfile 'stationary-tooltip2-v1'
Check ($tooltip.fullCases -eq 701 -and $tooltip.fullFiles -eq 176 -and $tooltip.selectedCases -eq 2 -and $tooltip.caseCounts.Count -eq 1) 'Stationary tooltip census changed.'
Check ($tooltip.caseCounts['v4-stationary-tooltip-layout.spec.js'] -eq 2) 'Stationary tooltip whole-file scope changed.'
Check ($viewport.fullCases -eq 699 -and $viewport.fullFiles -eq 175 -and $viewport.selectedCases -eq 82 -and !$viewport.caseCounts.Contains('v4-stationary-tooltip-layout.spec.js')) 'Stationary tooltip mutated historical viewport scope.'
Assert-FocusedPreparedProfile (New-Plan $tooltip) $tooltip;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $viewport) $tooltip} 'Viewport plan accepted as stationary tooltip.'
Reject {Assert-FocusedPreparedProfile (New-Plan $tooltip) $viewport} 'Stationary tooltip accepted as viewport plan.'
Reject {Assert-FocusedPreparedProfile (New-Plan $tooltip $true) $tooltip} 'Unprofiled stationary tooltip plan accepted.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'stationary-tooltip2-v1' $hash ('a'*64)} 'Missing, malformed or wrong tooltip pin accepted.'}
Assert-FocusedPlanHash 'stationary-tooltip2-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'stationary-tooltip2-v1' ('a'*64) ('a'*63)} 'Malformed actual tooltip pin accepted.'
$tooltipPlan=New-Plan $tooltip;$tooltipPlan.expectedDiscovery.caseCounts.'v4-stationary-tooltip-layout.spec.js'=1
Reject {Assert-FocusedPreparedProfile $tooltipPlan $tooltip} 'Reduced tooltip whole-file scope accepted.'
$tooltipPlan=New-Plan $tooltip;$tooltipPlan.expectedDiscovery.caseCounts|Add-Member -NotePropertyName 'extra.spec.js' -NotePropertyValue 1
Reject {Assert-FocusedPreparedProfile $tooltipPlan $tooltip} 'Extra tooltip whole-file scope accepted.'
$tooltipPlan=New-Plan $tooltip;$tooltipPlan.fullCases=699
Reject {Assert-FocusedPreparedProfile $tooltipPlan $tooltip} 'Old tooltip full census accepted.'
$tooltipPlan=New-Plan $tooltip;$tooltipPlan.fullFiles=175
Reject {Assert-FocusedPreparedProfile $tooltipPlan $tooltip} 'Old tooltip full file census accepted.'
Reject {Get-FocusedSelectionProfile 'STATIONARY-TOOLTIP2-V1'} 'Nonexact stationary tooltip profile accepted.'
$dense=Get-FocusedSelectionProfile 'dense-annotations2-v1'
Check ($dense.fullCases -eq 703 -and $dense.fullFiles -eq 177 -and $dense.selectedCases -eq 2 -and $dense.caseCounts.Count -eq 1) 'Dense annotation exact census changed.'
Check ($dense.caseCounts['v4-dense-scene-annotations.spec.js'] -eq 2) 'Dense annotation whole-file scope changed.'
Check ($tooltip.fullCases -eq 701 -and $tooltip.fullFiles -eq 176 -and !$tooltip.caseCounts.Contains('v4-dense-scene-annotations.spec.js')) 'Dense profile mutated historical tooltip census.'
Assert-FocusedPreparedProfile (New-Plan $dense) $dense;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $tooltip) $dense} 'Old tooltip plan accepted as dense.'
Reject {Assert-FocusedPreparedProfile (New-Plan $dense) $tooltip} 'Dense plan accepted as old tooltip.'
Reject {Assert-FocusedPreparedProfile (New-Plan $dense $true) $dense} 'Unprofiled dense plan accepted.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'dense-annotations2-v1' $hash ('a'*64)} 'Missing malformed or wrong dense pin accepted.'}
Assert-FocusedPlanHash 'dense-annotations2-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'dense-annotations2-v1' ('a'*64) ('a'*63)} 'Malformed actual dense pin accepted.'
$densePlan=New-Plan $dense;$densePlan.expectedDiscovery.caseCounts.'v4-dense-scene-annotations.spec.js'=1
Reject {Assert-FocusedPreparedProfile $densePlan $dense} 'Reduced dense scope accepted.'
$densePlan=New-Plan $dense;$densePlan.expectedDiscovery.caseCounts|Add-Member -NotePropertyName 'extra.spec.js' -NotePropertyValue 1
Reject {Assert-FocusedPreparedProfile $densePlan $dense} 'Extra dense file accepted.'
$densePlan=New-Plan $dense;$densePlan.fullCases=701
Reject {Assert-FocusedPreparedProfile $densePlan $dense} 'Old full case census accepted as dense.'
$densePlan=New-Plan $dense;$densePlan.fullFiles=176
Reject {Assert-FocusedPreparedProfile $densePlan $dense} 'Old full file census accepted as dense.'
Reject {Get-FocusedSelectionProfile 'DENSE-ANNOTATIONS2-V1'} 'Nonexact dense profile accepted.'
$exon=Get-FocusedSelectionProfile 'exon-overflow2-v1'
Check ($exon.fullCases -eq 705 -and $exon.fullFiles -eq 178 -and $exon.selectedCases -eq 2 -and $exon.caseCounts.Count -eq 1) 'Exon overflow exact census changed.'
Check ($exon.caseCounts['v4-exon-overflow.spec.js'] -eq 2) 'Exon overflow whole-file scope changed.'
Check ($dense.fullCases -eq 703 -and $dense.fullFiles -eq 177 -and !$dense.caseCounts.Contains('v4-exon-overflow.spec.js')) 'Exon profile mutated historical dense census.'
Assert-FocusedPreparedProfile (New-Plan $exon) $exon;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $dense) $exon} 'Old dense plan accepted as exon.'
Reject {Assert-FocusedPreparedProfile (New-Plan $exon) $dense} 'Exon plan accepted as old dense.'
Reject {Assert-FocusedPreparedProfile (New-Plan $exon $true) $exon} 'Unprofiled exon plan accepted.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'exon-overflow2-v1' $hash ('a'*64)} 'Missing malformed or wrong exon pin accepted.'}
Assert-FocusedPlanHash 'exon-overflow2-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'exon-overflow2-v1' ('a'*64) ('a'*63)} 'Malformed actual exon pin accepted.'
$exonPlan=New-Plan $exon;$exonPlan.expectedDiscovery.caseCounts.'v4-exon-overflow.spec.js'=1
Reject {Assert-FocusedPreparedProfile $exonPlan $exon} 'Reduced exon scope accepted.'
$exonPlan=New-Plan $exon;$exonPlan.expectedDiscovery.caseCounts|Add-Member -NotePropertyName 'extra.spec.js' -NotePropertyValue 1
Reject {Assert-FocusedPreparedProfile $exonPlan $exon} 'Extra exon file accepted.'
$exonPlan=New-Plan $exon;$exonPlan.fullCases=703
Reject {Assert-FocusedPreparedProfile $exonPlan $exon} 'Old full case census accepted as exon.'
$exonPlan=New-Plan $exon;$exonPlan.fullFiles=177
Reject {Assert-FocusedPreparedProfile $exonPlan $exon} 'Old full file census accepted as exon.'
Reject {Get-FocusedSelectionProfile 'EXON-OVERFLOW2-V1'} 'Nonexact exon profile accepted.'
$combined=Get-FocusedSelectionProfile 'annotation-exon4-v1'
Check ($combined.fullCases -eq 705 -and $combined.fullFiles -eq 178 -and $combined.selectedCases -eq 4 -and $combined.caseCounts.Count -eq 2) 'Combined annotation/exon census changed.'
Check ($combined.caseCounts['v4-dense-scene-annotations.spec.js'] -eq 2 -and $combined.caseCounts['v4-exon-overflow.spec.js'] -eq 2) 'Combined whole-file counts changed.'
Check ($dense.fullCases -eq 703 -and $dense.selectedCases -eq 2 -and $exon.fullCases -eq 705 -and $exon.selectedCases -eq 2) 'Combined profile mutated historical profiles.'
Assert-FocusedPreparedProfile (New-Plan $combined) $combined;$checks++
foreach($old in @($dense,$exon)){Reject {Assert-FocusedPreparedProfile (New-Plan $old) $combined} 'Single-file plan accepted as combined.';Reject {Assert-FocusedPreparedProfile (New-Plan $combined) $old} 'Combined plan accepted as single-file.'}
Reject {Assert-FocusedPreparedProfile (New-Plan $combined $true) $combined} 'Unprofiled combined plan accepted.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'annotation-exon4-v1' $hash ('a'*64)} 'Missing malformed or wrong combined pin accepted.'}
Assert-FocusedPlanHash 'annotation-exon4-v1' ('a'*64) ('A'*64);$checks++
Reject {Assert-FocusedPlanHash 'annotation-exon4-v1' ('a'*64) ('a'*63)} 'Malformed actual combined pin accepted.'
foreach($file in $combined.caseCounts.Keys){$combinedPlan=New-Plan $combined;$combinedPlan.expectedDiscovery.caseCounts.$file=1;Reject {Assert-FocusedPreparedProfile $combinedPlan $combined} 'Reduced combined whole-file count accepted.'}
$combinedPlan=New-Plan $combined;$combinedPlan.expectedDiscovery.caseCounts|Add-Member -NotePropertyName 'extra.spec.js' -NotePropertyValue 1
Reject {Assert-FocusedPreparedProfile $combinedPlan $combined} 'Extra combined file accepted.'
$combinedPlan=New-Plan $combined;$combinedPlan.expectedDiscovery.caseCounts.'v4-dense-scene-annotations.spec.js'=1;$combinedPlan.expectedDiscovery.caseCounts.'v4-exon-overflow.spec.js'=3
Reject {Assert-FocusedPreparedProfile $combinedPlan $combined} 'Redistributed combined counts accepted.'
$combinedPlan=New-Plan $combined;$combinedPlan.fullCases=703
Reject {Assert-FocusedPreparedProfile $combinedPlan $combined} 'Old full case census accepted as combined.'
$combinedPlan=New-Plan $combined;$combinedPlan.fullFiles=177
Reject {Assert-FocusedPreparedProfile $combinedPlan $combined} 'Old full file census accepted as combined.'
Reject {Get-FocusedSelectionProfile 'ANNOTATION-EXON4-V1'} 'Nonexact combined profile accepted.'
$readable=Get-FocusedSelectionProfile 'readable-annotation-exon8-v1'
Check ($readable.fullCases -eq 709 -and $readable.fullFiles -eq 180 -and $readable.selectedCases -eq 8 -and $readable.caseCounts.Count -eq 4) 'Readable annotation/exon exact prospective census changed.'
foreach($file in @('v4-dense-scene-annotations.spec.js','v4-exon-overflow.spec.js','v4-annotation-caption-density.spec.js','v4-exon-overflow-scroll.spec.js')){Check ($readable.caseCounts[$file] -eq 2) 'Readable whole-file pair missing.'}
Check ($combined.fullCases -eq 705 -and $combined.selectedCases -eq 4 -and $dense.fullCases -eq 703 -and $exon.selectedCases -eq 2) 'Readable profile mutated historical scopes.'
Assert-FocusedPreparedProfile (New-Plan $readable) $readable;$checks++
Reject {Assert-FocusedPreparedProfile (New-Plan $combined) $readable} 'Old combined plan accepted as readable.'
Reject {Assert-FocusedPreparedProfile (New-Plan $readable) $combined} 'Readable plan accepted as old combined.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'readable-annotation-exon8-v1' $hash ('a'*64)} 'Readable missing or mismatched pin accepted.'}
Assert-FocusedPlanHash 'readable-annotation-exon8-v1' ('a'*64) ('A'*64);$checks++
foreach($file in $readable.caseCounts.Keys){$p=New-Plan $readable;$p.expectedDiscovery.caseCounts.$file=1;Reject {Assert-FocusedPreparedProfile $p $readable} 'Readable reduced file accepted.'}
$p=New-Plan $readable;$p.expectedDiscovery.caseCounts.'v4-dense-scene-annotations.spec.js'=1;$p.expectedDiscovery.caseCounts.'v4-exon-overflow.spec.js'=3
Reject {Assert-FocusedPreparedProfile $p $readable} 'Readable redistributed counts accepted.'
$p=New-Plan $readable;$p.expectedDiscovery.caseCounts|Add-Member -NotePropertyName 'extra.spec.js' -NotePropertyValue 2
Reject {Assert-FocusedPreparedProfile $p $readable} 'Readable extra file accepted.'
$p=New-Plan $readable;$p.caseFiles[2]='e2e/wrong.spec.js'
Reject {Assert-FocusedPreparedProfile $p $readable} 'Readable wrong file accepted.'
$p=New-Plan $readable;$p.fullCases=705
Reject {Assert-FocusedPreparedProfile $p $readable} 'Readable wrong full case census accepted.'
$p=New-Plan $readable;$p.fullFiles=178
Reject {Assert-FocusedPreparedProfile $p $readable} 'Readable wrong full file census accepted.'
Reject {Get-FocusedSelectionProfile 'READABLE-ANNOTATION-EXON8-V1'} 'Nonexact readable profile accepted.'
$transcript=Get-FocusedSelectionProfile 'transcript-context2-v1'
Check ($transcript.fullCases -eq 709 -and $transcript.fullFiles -eq 180 -and $transcript.selectedCases -eq 2 -and $transcript.caseCounts.Count -eq 1 -and $transcript.caseCounts['v4-exon-overflow.spec.js'] -eq 2) 'Transcript exact scope changed.'
Check ($readable.selectedCases -eq 8 -and $exon.fullCases -eq 705 -and $exon.fullFiles -eq 178) 'Historical profile scope changed.'
Assert-FocusedPreparedProfile (New-Plan $transcript) $transcript;$checks++
foreach($mutation in @('missing','reduced','extra','wrong-file','full-cases','full-files','cross-profile')){
 $p=New-Plan $transcript
 switch($mutation){
 'missing' {$p.expectedDiscovery.caseCounts=[ordered]@{}}
 'reduced' {$p.expectedDiscovery.caseCounts.'v4-exon-overflow.spec.js'=1}
 'extra' {$p.caseFiles+=@('e2e/extra.spec.js')}
 'wrong-file' {$p.caseFiles[0]='e2e/wrong.spec.js'}
 'full-cases' {$p.fullCases=705}
 'full-files' {$p.fullFiles=178}
 'cross-profile' {$p.selectionProfile='readable-annotation-exon8-v1'}
 }
 Reject {Assert-FocusedPreparedProfile $p $transcript} 'Transcript altered scope accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan $readable) $transcript} 'Readable plan accepted as transcript.'
Reject {Assert-FocusedPreparedProfile (New-Plan $transcript) $readable} 'Transcript plan accepted as readable.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'transcript-context2-v1' $hash ('a'*64)} 'Transcript missing/mismatched pin accepted.'}
Assert-FocusedPlanHash 'transcript-context2-v1' ('a'*64) ('A'*64);$checks++
Reject {Get-FocusedSelectionProfile 'TRANSCRIPT-CONTEXT2-V1'} 'Nonexact transcript profile accepted.'
$residue=Get-FocusedSelectionProfile 'structure-residue2-v1'
Check ($residue.fullCases -eq 711 -and $residue.fullFiles -eq 181 -and $residue.selectedCases -eq 2 -and $residue.caseCounts.Count -eq 1 -and $residue.caseCounts['v4-structure-residue-inventory.spec.js'] -eq 2) 'Residue exact scope changed.'
Check ($transcript.fullCases -eq 709 -and $transcript.fullFiles -eq 180 -and $readable.selectedCases -eq 8) 'Residue profile mutated historical scopes.'
Assert-FocusedPreparedProfile (New-Plan $residue) $residue;$checks++
foreach($mutation in @('missing','reduced','extra','wrong-file','full-cases','full-files','cross-profile')){
 $p=New-Plan $residue
 switch($mutation){
 'missing' {$p.expectedDiscovery.caseCounts=[ordered]@{}}
 'reduced' {$p.expectedDiscovery.caseCounts.'v4-structure-residue-inventory.spec.js'=1}
 'extra' {$p.caseFiles+=@('e2e/extra.spec.js')}
 'wrong-file' {$p.caseFiles[0]='e2e/wrong.spec.js'}
 'full-cases' {$p.fullCases=709}
 'full-files' {$p.fullFiles=180}
 'cross-profile' {$p.selectionProfile='transcript-context2-v1'}
 }
 Reject {Assert-FocusedPreparedProfile $p $residue} 'Residue altered scope accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan $transcript) $residue} 'Transcript plan accepted as residue.'
Reject {Assert-FocusedPreparedProfile (New-Plan $residue) $transcript} 'Residue plan accepted as transcript.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'structure-residue2-v1' $hash ('a'*64)} 'Residue missing/mismatched pin accepted.'}
Assert-FocusedPlanHash 'structure-residue2-v1' ('a'*64) ('A'*64);$checks++
Reject {Get-FocusedSelectionProfile 'STRUCTURE-RESIDUE2-V1'} 'Nonexact residue profile accepted.'
$featureInventory=Get-FocusedSelectionProfile 'feature-inventory6-v1'
Check ($featureInventory.fullCases -eq 713 -and $featureInventory.fullFiles -eq 181 -and $featureInventory.selectedCases -eq 6 -and $featureInventory.caseCounts.Count -eq 1 -and $featureInventory.caseCounts['v4-native-selection-sync.spec.js'] -eq 6) 'Feature inventory exact scope changed.'
Check ($transcript.fullCases -eq 709 -and $transcript.fullFiles -eq 180 -and $readable.selectedCases -eq 8) 'Feature inventory profile mutated historical scopes.'
Assert-FocusedPreparedProfile (New-Plan $featureInventory) $featureInventory;$checks++
foreach($mutation in @('missing','reduced','extra','wrong-file','full-cases','full-files','cross-profile')){
 $p=New-Plan $featureInventory
 switch($mutation){
 'missing' {$p.expectedDiscovery.caseCounts=[ordered]@{}}
 'reduced' {$p.expectedDiscovery.caseCounts.'v4-native-selection-sync.spec.js'=1}
 'extra' {$p.caseFiles+=@('e2e/extra.spec.js')}
 'wrong-file' {$p.caseFiles[0]='e2e/wrong.spec.js'}
 'full-cases' {$p.fullCases=711}
 'full-files' {$p.fullFiles=180}
 'cross-profile' {$p.selectionProfile='transcript-context2-v1'}
 }
 Reject {Assert-FocusedPreparedProfile $p $featureInventory} 'Feature inventory altered scope accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan $transcript) $featureInventory} 'Transcript plan accepted as feature inventory.'
Reject {Assert-FocusedPreparedProfile (New-Plan $featureInventory) $transcript} 'Feature inventory plan accepted as transcript.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'feature-inventory6-v1' $hash ('a'*64)} 'Feature inventory missing/mismatched pin accepted.'}
Assert-FocusedPlanHash 'feature-inventory6-v1' ('a'*64) ('A'*64);$checks++
Reject {Get-FocusedSelectionProfile 'FEATURE-INVENTORY6-V1'} 'Nonexact feature inventory profile accepted.'
$transcriptCurrent=Get-FocusedSelectionProfile 'transcript-context2-v2'
Check ($transcriptCurrent.fullCases -eq 713 -and $transcriptCurrent.fullFiles -eq 181 -and $transcriptCurrent.selectedCases -eq 2 -and $transcriptCurrent.caseCounts.Count -eq 1 -and $transcriptCurrent.caseCounts['v4-exon-overflow.spec.js'] -eq 2) 'Current transcript exact scope changed.'
Check ($transcript.fullCases -eq 709 -and $transcript.fullFiles -eq 180 -and $readable.selectedCases -eq 8) 'Current transcript profile mutated historical scopes.'
Assert-FocusedPreparedProfile (New-Plan $transcriptCurrent) $transcriptCurrent;$checks++
foreach($mutation in @('missing','reduced','extra','wrong-file','full-cases','full-files','cross-profile')){
 $p=New-Plan $transcriptCurrent
 switch($mutation){
 'missing' {$p.expectedDiscovery.caseCounts=[ordered]@{}}
 'reduced' {$p.expectedDiscovery.caseCounts.'v4-exon-overflow.spec.js'=1}
 'extra' {$p.caseFiles+=@('e2e/extra.spec.js')}
 'wrong-file' {$p.caseFiles[0]='e2e/wrong.spec.js'}
 'full-cases' {$p.fullCases=711}
 'full-files' {$p.fullFiles=180}
 'cross-profile' {$p.selectionProfile='transcript-context2-v1'}
 }
 Reject {Assert-FocusedPreparedProfile $p $transcriptCurrent} 'Current transcript altered scope accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan $transcript) $transcriptCurrent} 'Transcript plan accepted as current transcript.'
Reject {Assert-FocusedPreparedProfile (New-Plan $transcriptCurrent) $transcript} 'Current transcript plan accepted as transcript.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'transcript-context2-v2' $hash ('a'*64)} 'Current transcript missing/mismatched pin accepted.'}
Assert-FocusedPlanHash 'transcript-context2-v2' ('a'*64) ('A'*64);$checks++
Reject {Get-FocusedSelectionProfile 'TRANSCRIPT-CONTEXT2-V2'} 'Nonexact current transcript profile accepted.'
$variantChanges=Get-FocusedSelectionProfile 'variant-changes2-v1'
Check ($variantChanges.fullCases -eq 715 -and $variantChanges.fullFiles -eq 182 -and $variantChanges.selectedCases -eq 2 -and $variantChanges.caseCounts.Count -eq 1 -and $variantChanges.caseCounts['v4-variant-change-disclosure.spec.js'] -eq 2) 'Current transcript exact scope changed.'
Check ($transcript.fullCases -eq 709 -and $transcript.fullFiles -eq 180 -and $readable.selectedCases -eq 8) 'Current transcript profile mutated historical scopes.'
Assert-FocusedPreparedProfile (New-Plan $variantChanges) $variantChanges;$checks++
foreach($mutation in @('missing','reduced','extra','wrong-file','full-cases','full-files','cross-profile')){
 $p=New-Plan $variantChanges
 switch($mutation){
 'missing' {$p.expectedDiscovery.caseCounts=[ordered]@{}}
 'reduced' {$p.expectedDiscovery.caseCounts.'v4-variant-change-disclosure.spec.js'=1}
 'extra' {$p.caseFiles+=@('e2e/extra.spec.js')}
 'wrong-file' {$p.caseFiles[0]='e2e/wrong.spec.js'}
 'full-cases' {$p.fullCases=711}
 'full-files' {$p.fullFiles=180}
 'cross-profile' {$p.selectionProfile='transcript-context2-v1'}
 }
 Reject {Assert-FocusedPreparedProfile $p $variantChanges} 'Current transcript altered scope accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan $transcript) $variantChanges} 'Transcript plan accepted as current transcript.'
Reject {Assert-FocusedPreparedProfile (New-Plan $variantChanges) $transcript} 'Current transcript plan accepted as transcript.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'variant-changes2-v1' $hash ('a'*64)} 'Current transcript missing/mismatched pin accepted.'}
Assert-FocusedPlanHash 'variant-changes2-v1' ('a'*64) ('A'*64);$checks++
Reject {Get-FocusedSelectionProfile 'VARIANT-CHANGES2-V1'} 'Nonexact current transcript profile accepted.'
$transcriptLatest=Get-FocusedSelectionProfile 'transcript-context2-v3'
Check ($transcriptLatest.fullCases -eq 715 -and $transcriptLatest.fullFiles -eq 182 -and $transcriptLatest.selectedCases -eq 2 -and $transcriptLatest.caseCounts.Count -eq 1 -and $transcriptLatest.caseCounts['v4-exon-overflow.spec.js'] -eq 2) 'Current transcript exact scope changed.'
Check ($transcript.fullCases -eq 709 -and $transcript.fullFiles -eq 180 -and $readable.selectedCases -eq 8) 'Current transcript profile mutated historical scopes.'
Assert-FocusedPreparedProfile (New-Plan $transcriptLatest) $transcriptLatest;$checks++
foreach($mutation in @('missing','reduced','extra','wrong-file','full-cases','full-files','cross-profile')){
 $p=New-Plan $transcriptLatest
 switch($mutation){
 'missing' {$p.expectedDiscovery.caseCounts=[ordered]@{}}
 'reduced' {$p.expectedDiscovery.caseCounts.'v4-exon-overflow.spec.js'=1}
 'extra' {$p.caseFiles+=@('e2e/extra.spec.js')}
 'wrong-file' {$p.caseFiles[0]='e2e/wrong.spec.js'}
 'full-cases' {$p.fullCases=711}
 'full-files' {$p.fullFiles=180}
 'cross-profile' {$p.selectionProfile='transcript-context2-v1'}
 }
 Reject {Assert-FocusedPreparedProfile $p $transcriptLatest} 'Current transcript altered scope accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan $transcript) $transcriptLatest} 'Transcript plan accepted as current transcript.'
Reject {Assert-FocusedPreparedProfile (New-Plan $transcriptLatest) $transcript} 'Current transcript plan accepted as transcript.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'transcript-context2-v3' $hash ('a'*64)} 'Current transcript missing/mismatched pin accepted.'}
Assert-FocusedPlanHash 'transcript-context2-v3' ('a'*64) ('A'*64);$checks++
Reject {Get-FocusedSelectionProfile 'TRANSCRIPT-CONTEXT2-V3'} 'Nonexact current transcript profile accepted.'
Reject {Assert-FocusedPreparedProfile (New-Plan $variantChanges) $transcriptLatest} 'Variant plan accepted as latest transcript.'
Reject {Assert-FocusedPreparedProfile (New-Plan $transcriptLatest) $variantChanges} 'Latest transcript plan accepted as variant.'
Check ($transcriptCurrent.fullCases -eq 713 -and $transcriptCurrent.fullFiles -eq 181) 'Historical transcript v2 census changed.'
$combinedRecovery=Get-FocusedSelectionProfile 'transcript-variant-recovery10-v1'
Check ($combinedRecovery.fullCases -eq 715 -and $combinedRecovery.fullFiles -eq 182 -and $combinedRecovery.selectedCases -eq 10 -and $combinedRecovery.caseCounts.Count -eq 4) 'Combined recovery census changed.'
foreach($entry in @(@('v4-exon-overflow.spec.js',2),@('v4-variant-change-disclosure.spec.js',2),@('v4-graphics-draft-recovery.spec.js',2),@('v4-graphics-recovery-reachability.spec.js',4))){Check ($combinedRecovery.caseCounts[$entry[0]] -eq $entry[1]) 'Combined recovery per-file count changed.'}
Assert-FocusedPreparedProfile (New-Plan $combinedRecovery) $combinedRecovery;$checks++
foreach($mutation in @('missing','reduced','extra','wrong-file','full-cases','full-files','cross-profile')){
 $p=New-Plan $combinedRecovery
 switch($mutation){
 'missing' {$p.expectedDiscovery.caseCounts=[ordered]@{}}
 'reduced' {$p.expectedDiscovery.caseCounts.'v4-graphics-recovery-reachability.spec.js'=3}
 'extra' {$p.caseFiles+=@('e2e/extra.spec.js')}
 'wrong-file' {$p.caseFiles[0]='e2e/wrong.spec.js'}
 'full-cases' {$p.fullCases=713}
 'full-files' {$p.fullFiles=181}
 'cross-profile' {$p.selectionProfile='variant-changes2-v1'}
 }
 Reject {Assert-FocusedPreparedProfile $p $combinedRecovery} 'Altered combined recovery selection accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan $variantChanges) $combinedRecovery} 'Variant-only plan accepted as combined recovery.'
Reject {Assert-FocusedPreparedProfile (New-Plan $combinedRecovery) $variantChanges} 'Combined recovery accepted as variant-only.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'transcript-variant-recovery10-v1' $hash ('a'*64)} 'Combined recovery missing or wrong pin accepted.'}
Assert-FocusedPlanHash 'transcript-variant-recovery10-v1' ('a'*64) ('A'*64);$checks++
Reject {Get-FocusedSelectionProfile 'TRANSCRIPT-VARIANT-RECOVERY10-V1'} 'Nonexact combined recovery name accepted.'
$pendingRecovery=Get-FocusedSelectionProfile 'variant-working-pending6-v1'
Check ($pendingRecovery.fullCases -eq 719 -and $pendingRecovery.fullFiles -eq 184 -and $pendingRecovery.selectedCases -eq 6 -and $pendingRecovery.caseCounts.Count -eq 3) 'Combined recovery census changed.'
foreach($entry in @(@('v4-variant-change-disclosure.spec.js',2),@('v4-working-transcript-disclosure.spec.js',2),@('v4-graphics-pending-retry.spec.js',2))){Check ($pendingRecovery.caseCounts[$entry[0]] -eq $entry[1]) 'Combined recovery per-file count changed.'}
Assert-FocusedPreparedProfile (New-Plan $pendingRecovery) $pendingRecovery;$checks++
foreach($mutation in @('missing','reduced','extra','wrong-file','full-cases','full-files','cross-profile')){
 $p=New-Plan $pendingRecovery
 switch($mutation){
 'missing' {$p.expectedDiscovery.caseCounts=[ordered]@{}}
 'reduced' {$p.expectedDiscovery.caseCounts.'v4-graphics-pending-retry.spec.js'=1}
 'extra' {$p.caseFiles+=@('e2e/extra.spec.js')}
 'wrong-file' {$p.caseFiles[0]='e2e/wrong.spec.js'}
 'full-cases' {$p.fullCases=713}
 'full-files' {$p.fullFiles=181}
 'cross-profile' {$p.selectionProfile='variant-changes2-v1'}
 }
 Reject {Assert-FocusedPreparedProfile $p $pendingRecovery} 'Altered combined recovery selection accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan $variantChanges) $pendingRecovery} 'Variant-only plan accepted as combined recovery.'
Reject {Assert-FocusedPreparedProfile (New-Plan $pendingRecovery) $variantChanges} 'Combined recovery accepted as variant-only.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'variant-working-pending6-v1' $hash ('a'*64)} 'Combined recovery missing or wrong pin accepted.'}
Assert-FocusedPlanHash 'variant-working-pending6-v1' ('a'*64) ('A'*64);$checks++
Reject {Get-FocusedSelectionProfile 'VARIANT-WORKING-PENDING6-V1'} 'Nonexact combined recovery name accepted.'
$workingAF3=Get-FocusedSelectionProfile 'working-af3-recovery4-v1'
Check ($workingAF3.fullCases -eq 721 -and $workingAF3.fullFiles -eq 185 -and $workingAF3.selectedCases -eq 4 -and $workingAF3.caseCounts.Count -eq 2) 'Combined recovery census changed.'
foreach($entry in @(@('v4-working-transcript-disclosure.spec.js',2),@('v4-af3-declaration-recovery.spec.js',2))){Check ($workingAF3.caseCounts[$entry[0]] -eq $entry[1]) 'Combined recovery per-file count changed.'}
Assert-FocusedPreparedProfile (New-Plan $workingAF3) $workingAF3;$checks++
foreach($mutation in @('missing','reduced','extra','wrong-file','full-cases','full-files','cross-profile')){
 $p=New-Plan $workingAF3
 switch($mutation){
 'missing' {$p.expectedDiscovery.caseCounts=[ordered]@{}}
 'reduced' {$p.expectedDiscovery.caseCounts.'v4-af3-declaration-recovery.spec.js'=1}
 'extra' {$p.caseFiles+=@('e2e/extra.spec.js')}
 'wrong-file' {$p.caseFiles[0]='e2e/wrong.spec.js'}
 'full-cases' {$p.fullCases=713}
 'full-files' {$p.fullFiles=181}
 'cross-profile' {$p.selectionProfile='variant-changes2-v1'}
 }
 Reject {Assert-FocusedPreparedProfile $p $workingAF3} 'Altered combined recovery selection accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan $variantChanges) $workingAF3} 'Variant-only plan accepted as combined recovery.'
Reject {Assert-FocusedPreparedProfile (New-Plan $workingAF3) $variantChanges} 'Combined recovery accepted as variant-only.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'working-af3-recovery4-v1' $hash ('a'*64)} 'Combined recovery missing or wrong pin accepted.'}
Assert-FocusedPlanHash 'working-af3-recovery4-v1' ('a'*64) ('A'*64);$checks++
Reject {Get-FocusedSelectionProfile 'WORKING-AF3-RECOVERY4-V1'} 'Nonexact combined recovery name accepted.'
$atlasAF3=Get-FocusedSelectionProfile 'af3-atlas-recovery4-v1'
Check ($atlasAF3.fullCases -eq 723 -and $atlasAF3.fullFiles -eq 186 -and $atlasAF3.selectedCases -eq 4 -and $atlasAF3.caseCounts.Count -eq 2) 'Combined recovery census changed.'
foreach($entry in @(@('v4-atlas-gene-recovery.spec.js',2),@('v4-af3-declaration-recovery.spec.js',2))){Check ($atlasAF3.caseCounts[$entry[0]] -eq $entry[1]) 'Combined recovery per-file count changed.'}
Assert-FocusedPreparedProfile (New-Plan $atlasAF3) $atlasAF3;$checks++
foreach($mutation in @('missing','reduced','extra','wrong-file','full-cases','full-files','cross-profile')){
 $p=New-Plan $atlasAF3
 switch($mutation){
 'missing' {$p.expectedDiscovery.caseCounts=[ordered]@{}}
 'reduced' {$p.expectedDiscovery.caseCounts.'v4-af3-declaration-recovery.spec.js'=1}
 'extra' {$p.caseFiles+=@('e2e/extra.spec.js')}
 'wrong-file' {$p.caseFiles[0]='e2e/wrong.spec.js'}
 'full-cases' {$p.fullCases=713}
 'full-files' {$p.fullFiles=181}
 'cross-profile' {$p.selectionProfile='variant-changes2-v1'}
 }
 Reject {Assert-FocusedPreparedProfile $p $atlasAF3} 'Altered combined recovery selection accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan $variantChanges) $atlasAF3} 'Variant-only plan accepted as combined recovery.'
Reject {Assert-FocusedPreparedProfile (New-Plan $atlasAF3) $variantChanges} 'Combined recovery accepted as variant-only.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'af3-atlas-recovery4-v1' $hash ('a'*64)} 'Combined recovery missing or wrong pin accepted.'}
Assert-FocusedPlanHash 'af3-atlas-recovery4-v1' ('a'*64) ('A'*64);$checks++
Reject {Get-FocusedSelectionProfile 'AF3-ATLAS-RECOVERY4-V1'} 'Nonexact combined recovery name accepted.'
$atlasDetailAF3=Get-FocusedSelectionProfile 'af3-atlas-detail6-v1'
Check ($atlasDetailAF3.fullCases -eq 725 -and $atlasDetailAF3.fullFiles -eq 187 -and $atlasDetailAF3.selectedCases -eq 6 -and $atlasDetailAF3.caseCounts.Count -eq 3) 'Combined recovery census changed.'
foreach($entry in @(@('v4-atlas-gene-recovery.spec.js',2),@('v4-af3-declaration-recovery.spec.js',2),@('v4-chromosome-gene-recovery.spec.js',2))){Check ($atlasDetailAF3.caseCounts[$entry[0]] -eq $entry[1]) 'Combined recovery per-file count changed.'}
Assert-FocusedPreparedProfile (New-Plan $atlasDetailAF3) $atlasDetailAF3;$checks++
foreach($mutation in @('missing','reduced','extra','wrong-file','full-cases','full-files','cross-profile')){
 $p=New-Plan $atlasDetailAF3
 switch($mutation){
 'missing' {$p.expectedDiscovery.caseCounts=[ordered]@{}}
 'reduced' {$p.expectedDiscovery.caseCounts.'v4-af3-declaration-recovery.spec.js'=1}
 'extra' {$p.caseFiles+=@('e2e/extra.spec.js')}
 'wrong-file' {$p.caseFiles[0]='e2e/wrong.spec.js'}
 'full-cases' {$p.fullCases=713}
 'full-files' {$p.fullFiles=181}
 'cross-profile' {$p.selectionProfile='variant-changes2-v1'}
 }
 Reject {Assert-FocusedPreparedProfile $p $atlasDetailAF3} 'Altered combined recovery selection accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan $variantChanges) $atlasDetailAF3} 'Variant-only plan accepted as combined recovery.'
Reject {Assert-FocusedPreparedProfile (New-Plan $atlasDetailAF3) $variantChanges} 'Combined recovery accepted as variant-only.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'af3-atlas-detail6-v1' $hash ('a'*64)} 'Combined recovery missing or wrong pin accepted.'}
Assert-FocusedPlanHash 'af3-atlas-detail6-v1' ('a'*64) ('A'*64);$checks++
Reject {Get-FocusedSelectionProfile 'AF3-ATLAS-DETAIL6-V1'} 'Nonexact combined recovery name accepted.'
$workflowCore=Get-FocusedSelectionProfile 'workflow-core102-v1'
Check ($workflowCore.fullCases -eq 725 -and $workflowCore.fullFiles -eq 187 -and $workflowCore.selectedCases -eq 102 -and $workflowCore.caseCounts.Count -eq 16) 'Broad core exact census changed.'
$expectedCore=[ordered]@{'v4-browsing-working-ownership.spec.js'=2;'v4-import-staging.spec.js'=4;'v4-native-selection-sync.spec.js'=6;'v4-annotation-endpoint-drafts.spec.js'=2;'v4-draft-difference.spec.js'=2;'v4-automatic.spec.js'=10;'v4-gc-summary.spec.js'=2;'v4-transcripts-scales.spec.js'=8;'v4-variants.spec.js'=2;'v4-pending-guide-freshness.spec.js'=2;'v4-primer-pair-selection.spec.js'=4;'v4-context-input-ownership.spec.js'=2;'v4-proposals.spec.js'=4;'v4-compound-recovery.spec.js'=4;'v4-sync-pause.spec.js'=2;'v4-tool-parity.spec.js'=46}
foreach($key in $expectedCore.Keys){Check ($workflowCore.caseCounts[$key] -eq $expectedCore[$key]) 'Broad core per-file count changed.'}
Assert-FocusedPreparedProfile (New-Plan $workflowCore) $workflowCore;$checks++
foreach($mutation in @('missing','reduced','extra','wrong-file','full-cases','full-files','cross-profile')){
 $p=New-Plan $workflowCore
 switch($mutation){
 'missing' {$p.expectedDiscovery.caseCounts=[ordered]@{}}
 'reduced' {$p.expectedDiscovery.caseCounts.'v4-tool-parity.spec.js'=45}
 'extra' {$p.caseFiles+=@('e2e/extra.spec.js')}
 'wrong-file' {$p.caseFiles[0]='e2e/wrong.spec.js'}
 'full-cases' {$p.fullCases=723}
 'full-files' {$p.fullFiles=186}
 'cross-profile' {$p.selectionProfile='af3-atlas-detail6-v1'}
 }
 Reject {Assert-FocusedPreparedProfile $p $workflowCore} 'Altered broad core selection accepted.'
}
Reject {Assert-FocusedPreparedProfile (New-Plan $atlasDetailAF3) $workflowCore} 'Recovery-only plan accepted as broad core.'
Reject {Assert-FocusedPreparedProfile (New-Plan $workflowCore) $atlasDetailAF3} 'Broad core accepted as recovery-only.'
foreach($hash in @('',('a'*63),('b'*64))){Reject {Assert-FocusedPlanHash 'workflow-core102-v1' $hash ('a'*64)} 'Broad core missing or wrong pin accepted.'}
Assert-FocusedPlanHash 'workflow-core102-v1' ('a'*64) ('A'*64);$checks++
Reject {Get-FocusedSelectionProfile 'WORKFLOW-CORE102-V1'} 'Nonexact broad core name accepted.'
Assert-FocusedSocketDiagnosticOff $null;$checks++
foreach($value in @('1','0','','true')){Reject {Assert-FocusedSocketDiagnosticOff $value} 'Inherited server socket diagnostic accepted.'}
Check ($source.Contains("Assert-FocusedSocketDiagnosticOff ([Environment]::GetEnvironmentVariable('BIOLENS_SERVER_SOCKET_DIAGNOSTIC','Process'))")) 'Focused entrypoint socket guard missing.'
Check ($source.Contains("serverSocketDiagnostic='OFF';selectionProfile=")) 'Focused explicit socket OFF manifest missing.'
foreach($value in @('ON','1',$null)){$p=New-Plan $old;$p|Add-Member -NotePropertyName serverSocketDiagnostic -NotePropertyValue $value;Reject {Assert-FocusedPreparedProfile $p $old} 'Altered server socket diagnostic manifest accepted.'}
$p=New-Plan $old;$p|Add-Member -NotePropertyName serverSocketDiagnostic -NotePropertyValue 'OFF';Assert-FocusedPreparedProfile $p $old;$checks++
Write-Output "PURE PROFILE CHECKS PASSED: $checks. No capture, discovery, hash or browser executed."
