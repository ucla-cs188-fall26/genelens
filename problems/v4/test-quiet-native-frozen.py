"""Pure policy fixtures only. No actual process, discovery, file or browser IO."""
import copy
import json
import importlib.util
import pathlib
import unittest
from types import SimpleNamespace
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('quiet_generic_fixture',pathlib.Path(__file__).with_name('run-quiet-native-frozen.py'))
runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)

class Tests(unittest.TestCase):
    def test_socket_diagnostic_is_separately_off_in_all_existing_native_modes(self):
        for cpu,timeline,phase in ((False,False,False),(True,False,False),(False,True,False),(False,False,True)):
            with patch.object(runner,'CPU_DIAGNOSTIC',cpu),patch.object(runner,'TIMELINE_DIAGNOSTIC',timeline),patch.object(runner,'PHASE_DIAGNOSTIC',phase):
                env=runner.environment({},pathlib.Path('capture'),pathlib.Path('python.exe'),pathlib.Path('report'))
                prepared={'schema':runner.mode_contract()['preparedSchema'],'captureStarted':False,'environment':env,**runner.mode_fields()}
                runner.validate_prepared_mode(prepared)  # Existing absent-field receipts remain compatible.
                runner.validate_prepared_mode({**prepared,'serverSocketDiagnostic':'OFF'})
                for value in ('1','0','','true'):
                    with self.subTest(cpu=cpu,timeline=timeline,phase=phase,value=value):
                        with self.assertRaises(ValueError):runner.environment({'BIOLENS_SERVER_SOCKET_DIAGNOSTIC':value},pathlib.Path('capture'),pathlib.Path('python.exe'),pathlib.Path('report'))
                        with self.assertRaises(ValueError):runner.validate_mode_environment({**env,'BIOLENS_SERVER_SOCKET_DIAGNOSTIC':value})
                with self.assertRaises(ValueError):runner.validate_prepared_mode({**prepared,'serverSocketDiagnostic':'ON'})
        with patch.dict(runner.os.environ,{'BIOLENS_SERVER_SOCKET_DIAGNOSTIC':'1'}),patch.object(runner,'configure',side_effect=AssertionError('IO reached')):
            with self.assertRaises(ValueError):runner.prepare(SimpleNamespace(plan_sha256='a'*64))
            with self.assertRaises(ValueError):runner.capture_once(SimpleNamespace(plan_sha256='a'*64,prepared_sha256='b'*64))

    def setUp(self):
        runner._measured_identities.clear()
        runner.configure_expectations(SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172))

    def tree(self,app_blob='1'*40,html_blob='2'*40):
        paths={'src/App.jsx','shared/model.js','server/index.js','public/icon.svg','index.html','package.json','package-lock.json','vite.config.js','playwright.config.js',*runner.base.ORIGINAL_MEASUREMENT,'problems/v4/check-event-timing-budget.mjs'}
        return ''.join('100644 blob '+(app_blob if path=='src/App.jsx'else html_blob if path=='index.html'else '2'*40)+'\t'+path+'\0'for path in sorted(paths))

    def roles(self):
        return {'html':'index.html','mainScript':'assets/index-EXAMPLE.js','sceneScript':'assets/GenomeScene-EXAMPLE.js','importWorker':'assets/import-worker-EXAMPLE.js','automaticWorker':'assets/automatic-analysis.worker-EXAMPLE.js','embeddedWasm':runner.policy.EMBEDDED_WASM['path'],'stylesheet':'assets/index-EXAMPLE.css'}

    def plan(self):
        return {'schema':'biolens-quiet-native-root-plan/1','approvedFor':'one-original-native40-quiet-strict-gate','commit':runner.COMMIT,'baseline':runner.COMMIT,'captureName':runner.CAPTURE_NAME,'buildInventorySha256':'a'*64,'buildReceiptSha256':'b'*64,'fullDiscoverySha256':'c'*64,'fullCaseCount':691,'fullFileCount':172,'launcherSourceSha256':{name:'d'*64 for name in runner.CLOSURE},'nativeFixtureBlob':runner.policy.CURRENT_NATIVE_FIXTURE_BLOB}

    def test_default_denies_before_io_and_capture_requires_independent_prepared_hash(self):
        with patch.object(runner,'configure',side_effect=AssertionError('IO reached')):
            with self.assertRaises(ValueError):runner.prepare(SimpleNamespace(plan_sha256=None))
            with self.assertRaises(ValueError):runner.capture_once(SimpleNamespace(plan_sha256='a'*64,prepared_sha256=None))

    def test_exact_commit_scope_and_source_pins_fail_closed(self):
        value=self.plan();self.assertIs(runner.validate_plan(value),value)
        for field,replacement in [('commit','c'*40),('baseline','c'*40),('captureName','other'),('approvedFor','phase'),('fullCaseCount',690),('fullFileCount',171),('nativeFixtureBlob','f'*40),('buildInventorySha256','bad')]:
            with self.subTest(field=field),self.assertRaises(ValueError):runner.validate_plan({**value,field:replacement})
        changed=copy.deepcopy(value);changed['launcherSourceSha256'].pop('native-phase-windows-job.py')
        with self.assertRaises(ValueError):runner.validate_plan(changed)
        self.assertIn('public',runner.base.CLOSURE);self.assertIn('problems/v4/check-event-timing-budget.mjs',runner.base.CLOSURE)

    def test_complete17_inventory_and_embedded_wasm_are_required(self):
        roles=self.roles();names=set(roles.values())|{'third-party/hash-wasm.txt'}|{f'assets/other-{i}.js'for i in range(9)}
        files={name:{'bytes':42,'sha256':'a'*64}for name in names};wasm=runner.policy.EMBEDDED_WASM
        files[wasm['path']]={key:wasm[key]for key in ('bytes','sha256')}
        value={'schema':'biolens-full-dist-inventory/1','buildSourceCommit':runner.COMMIT,'buildReceiptSha256':'b'*64,'files':files,'embeddedWasmAsset':dict(wasm),'assetRoles':roles}
        self.assertIs(runner.validate_inventory(value,'b'*64),value);self.assertEqual(len(files),17)
        for change in ('missing','extra','wasm','runtime','receipt','boolbytes'):
            bad=copy.deepcopy(value)
            if change=='missing':bad['files'].pop('index.html')
            elif change=='extra':bad['files']['extra.js']={'bytes':1,'sha256':'a'*64}
            elif change=='wasm':bad['files'][wasm['path']]['sha256']='f'*64
            elif change=='runtime':bad['buildSourceCommit']='c'*40
            elif change=='receipt':bad['buildReceiptSha256']='c'*64
            else:bad['files']['index.html']['bytes']=True
            with self.subTest(change=change),self.assertRaises(ValueError):runner.validate_inventory(bad,'b'*64)

    def test_profiling_build_marker_cannot_enter_quiet_or_existing_diagnostic_modes(self):
        roles=self.roles();inventory={'assetRoles':roles}
        entries='<script src="/'+roles['mainScript']+'"></script><link href="/'+roles['stylesheet']+'">'
        markers=(
            '<meta name="biolens-build-mode" content="react-render-profile-v1">',
            "<META CONTENT='react-render-profile-v1' NAME='BIOLENS-BUILD-MODE' />",
            '<meta name="biolens-build&#45;mode" content="react-render-profile-v1">',
            '<meta name=" biolens-build-mode " content="unknown">',
            '<meta name="other" name="biolens-build-mode">',
        )
        for marker in markers:
            with self.subTest(marker=marker),patch.object(runner.base,'raw',return_value=(entries+marker).encode()):
                with self.assertRaisesRegex(ValueError,'diagnostic build mode'):runner.verify_asset_roles(pathlib.Path('fixture'),inventory)
        with patch.object(runner.base,'raw',return_value=(entries+'<!-- <meta name="biolens-build-mode"> -->').encode()):
            runner.verify_asset_roles(pathlib.Path('fixture'),inventory)

    def test_all8off_both_ackaliases_reset_no_parent_environment_mutation(self):
        original={key:'1'for key in runner.policy.TOUCHED};before=dict(original)
        env=runner.environment(original,pathlib.Path('capture'),pathlib.Path('python.exe'),pathlib.Path('report'))
        self.assertEqual(original,before)
        self.assertTrue(all(key not in env for key in runner.policy.SWITCHES))
        self.assertNotIn('BIOLENS_E2E_ACK_MODE',env);self.assertEqual(env['BIOLENS_ACK_MODE'],'production-compact');self.assertEqual(env['BIOLENS_BENCHMARK_STRAND'],'forward');self.assertEqual(env['BIOLENS_NATIVE_GPU'],'1')

    def observations(self):
        operations=[]
        for layout in ('Studio','Immersive'):
            for kind in ('key','click'):
                for i in range(10):operations.append({'id':f'{layout}-{kind}-{i}','status':'observed','visibleVerified':True,'events':[{'trusted':True}],'entries':[{'duration':56 if not operations else 24}],'duration':56 if not operations else 24,'editTarget':{'strand':'+','start':0,'end':1,'sequence':'T'}})
        return {'instrumented':False,'scientific':0,'errors':[],'unexpected':[],'protocolFailures':[],'acknowledgmentProtocol':{'mode':'production-compact','postEventWorkspaceGets':0},'orientation':{'name':'forward','strand':'+'},'device':{'gpu':'Intel Iris Xe D3D11','viewport':[1440,1000],'dpr':1},'scope':{'bases':100000,'genes':400,'signals':2000,'profiles':5,'externalScientificSubmissions':0},'calibrationBefore':{'delivered':True},'calibrationAfter':{'delivered':True},'operations':operations}

    def test_all40_firstkey_and_quiet_contract_not_a_fake_budget_pass(self):
        value=self.observations();runner.validate_observation(value);self.assertEqual(value['operations'][0]['duration'],56)
        for change in ('firstkey','reorder','censor','untrusted','instrumented','phase','ack','gpu','viewport'):
            bad=copy.deepcopy(value)
            if change=='firstkey':bad['operations'].pop(0)
            elif change=='reorder':bad['operations'][0],bad['operations'][1]=bad['operations'][1],bad['operations'][0]
            elif change=='censor':bad['operations'][0]['status']='censored-candidate'
            elif change=='untrusted':bad['operations'][0]['events'][0]['trusted']=False
            elif change=='instrumented':bad['instrumented']=True
            elif change=='phase':bad['phaseInstrumentation']={'enabled':True}
            elif change=='ack':bad['acknowledgmentProtocol']['mode']='legacy-full-snapshot'
            elif change=='gpu':bad['device']['gpu']='SwiftShader'
            else:bad['device']['viewport']=[800,600]
            with self.subTest(change=change),self.assertRaises(ValueError):runner.validate_observation(bad)

    def test_owned_receipt_preserves_nonzero_exit_and_environment_without_real_process(self):
        fake=SimpleNamespace(run_owned=lambda *args:{'exitCode':1,'timedOut':False,'ownedJobActiveProcessesAfterCleanup':0})
        receipts=[]
        with patch.object(runner.base,'load',return_value=fake),patch.object(runner.base,'publish',side_effect=lambda path,value:receipts.append(value)),patch.object(runner.base,'port_clear'):
            result=runner.owned([],None,{},None,None,30)
        self.assertEqual(result['exitCode'],1);self.assertTrue(receipts[0]['callerTempTmpUnchanged'])

    def test_explicit_expectations_not_inferred_from_plan_and_future_candidates_need_no_filename_code(self):
        for commit,cases,files in ((None,691,172),('bad',691,172),('a'*40,True,172),('a'*40,691,0),('a'*40,2,3)):
            with self.assertRaises(ValueError):runner.configure_expectations(SimpleNamespace(expected_commit=commit,expected_full_cases=cases,expected_full_files=files))
        runner.configure_expectations(SimpleNamespace(expected_commit='b'*40,expected_full_cases=700,expected_full_files=175))
        value=self.plan();value['fullCaseCount']=700;value['fullFileCount']=175
        self.assertIs(runner.validate_plan(value),value)
        value['commit']='c'*40
        with self.assertRaises(ValueError):runner.validate_plan(value)

    def test_asset_roles_are_unique_complete_typed_and_present_in_real_html(self):
        roles=self.roles();files={name:{'bytes':1,'sha256':'a'*64}for name in set(roles.values())|{'third-party/hash-wasm.txt'}|{f'assets/other-{i}.js'for i in range(9)}}
        files[roles['embeddedWasm']]={key:runner.policy.EMBEDDED_WASM[key]for key in ('bytes','sha256')}
        value={'schema':'biolens-full-dist-inventory/1','buildSourceCommit':runner.COMMIT,'buildReceiptSha256':'b'*64,'files':files,'embeddedWasmAsset':dict(runner.policy.EMBEDDED_WASM),'assetRoles':roles}
        for change in ('missing','duplicate','wrongtype','unknown'):
            bad=copy.deepcopy(value)
            if change=='missing':bad['assetRoles'].pop('sceneScript')
            elif change=='duplicate':bad['assetRoles']['sceneScript']=roles['mainScript']
            elif change=='wrongtype':bad['assetRoles']['sceneScript']=roles['stylesheet']
            else:bad['assetRoles']['sceneScript']='assets/GenomeScene-missing.js'
            with self.subTest(change=change),self.assertRaises(ValueError):runner.validate_inventory(bad,'b'*64)
        html=('<script src="/'+roles['mainScript']+'"></script><link href="/'+roles['stylesheet']+'">').encode()
        with patch.object(runner.base,'raw',return_value=html):runner.verify_asset_roles(pathlib.Path('fixture'),value)
        with patch.object(runner.base,'raw',return_value=b'<html></html>'):
            with self.assertRaises(ValueError):runner.verify_asset_roles(pathlib.Path('fixture'),value)

    def test_original_strict_gate_blob_cannot_be_changed_by_root_plan(self):
        args=SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172,repository_path='repo',python_executable='python.exe',dependency_root='deps',root_plan='plan',build_inventory='inventory',build_receipt='receipt',expected_discovery='discovery')
        with patch.object(runner.base,'configure_runtime'),patch.object(runner.base,'configure_metadata'),patch.object(runner.base,'git',side_effect=['a'*40,'f'*40]):
            with self.assertRaisesRegex(ValueError,'budget gate changed'):runner.configure(args)

    def test_prior_same_commit_quiet_attempt_is_rejected_even_under_historical_name(self):
        directory=pathlib.Path('v4-quiet-native44-example-v1')
        with patch.object(pathlib.Path,'glob',return_value=[directory]),patch.object(pathlib.Path,'exists',return_value=True),patch.object(runner.base,'safe'),patch.object(runner.base,'git',return_value=self.tree()),patch.object(runner.base,'raw',return_value=('{"commit":"'+runner.COMMIT+'"}').encode()):
            with self.assertRaisesRegex(ValueError,'already has a quiet attempt'):runner.reject_prior_quiet_attempt()
            runner.reject_prior_quiet_attempt(exclude=directory)

    def test_docs_only_new_commit_cannot_reroll_identical_measured_source(self):
        directory=pathlib.Path('v4-quiet-native44-historical-v1')
        with patch.object(pathlib.Path,'glob',return_value=[directory]),patch.object(pathlib.Path,'exists',return_value=True),patch.object(runner.base,'safe'),patch.object(runner.base,'git',return_value=self.tree())as git,patch.object(runner.base,'raw',return_value=b'{"commit":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}'):
            with self.assertRaisesRegex(ValueError,'docs-only reroll'):runner.reject_prior_quiet_attempt()
            self.assertEqual(git.call_count,2,'One tree read per distinct runtime commit')
            self.assertTrue(all(call.args[:4]==('ls-tree','-r','-z','--full-tree')for call in git.call_args_list))
        self.assertNotIn('tests',runner.MEASURED_PATHS)
        self.assertNotIn('e2e/v4-browser-benchmark.spec.js',runner.MEASURED_PATHS)

    def test_actual_app_blob_change_is_eligible_and_history_commits_are_cached(self):
        directory=pathlib.Path('v4-quiet-native44-historical-v1')
        def tree(*args):return self.tree('3'*40 if args[4]==runner.COMMIT else '1'*40)
        with patch.object(pathlib.Path,'glob',return_value=[directory]),patch.object(pathlib.Path,'exists',lambda path:path.name!='prepared.json'),patch.object(runner.base,'safe'),patch.object(runner.base,'git',side_effect=tree)as git,patch.object(runner.base,'raw',return_value=b'{"runtimeCommit":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}'):
            identity=runner.reject_prior_quiet_attempt();self.assertEqual(identity['schema'],'biolens-quiet-measured-source/1')
            self.assertEqual(git.call_count,2,'Repeated start/preflight pins reuse the same immutable tree identity')
            self.assertEqual(identity,runner.reject_prior_quiet_attempt());self.assertEqual(git.call_count,2)

    def test_prepared_only_history_requires_identity_and_blocks_same_source(self):
        directory=pathlib.Path('v4-quiet-native-prepared-v1')
        previous={'schema':'biolens-quiet-measured-source/1','sha256':'b'*64,'files':20}
        candidate={**previous,'sha256':'a'*64}
        record={'schema':'biolens-quiet-native-prepared/1','commit':'b'*40,'measuredSourceIdentity':previous}
        def identity(commit):return candidate if commit==runner.COMMIT else previous
        with patch.object(pathlib.Path,'glob',return_value=[directory]),patch.object(pathlib.Path,'exists',lambda path:path.name=='prepared.json'),patch.object(runner.base,'safe'),patch.object(runner,'measured_source_identity',side_effect=identity),patch.object(runner.base,'raw',side_effect=lambda path:json.dumps(record).encode()):
            self.assertEqual(runner.reject_prior_quiet_attempt(),candidate)
            for mutation in ({'schema':'wrong'},{'measuredSourceIdentity':None},{'commit':'short'}):
                bad={**record,**mutation}
                with patch.object(runner.base,'raw',return_value=json.dumps(bad).encode()),self.assertRaises(ValueError):runner.reject_prior_quiet_attempt()
            missing={key:value for key,value in record.items()if key!='measuredSourceIdentity'}
            with patch.object(runner.base,'raw',return_value=json.dumps(missing).encode()),self.assertRaises(ValueError):runner.reject_prior_quiet_attempt()
            with patch.object(runner,'measured_source_identity',return_value=previous),self.assertRaisesRegex(ValueError,'docs-only reroll'):runner.reject_prior_quiet_attempt()
            # Capture-once separately verifies its current prepared receipt.
            self.assertEqual(runner.reject_prior_quiet_attempt(exclude=directory),candidate)

    def test_original44_prepared_receipt_requires_exact_raw_pin_path_and_commit(self):
        directory=pathlib.Path('v4-quiet-native44-original-v1')
        previous={'schema':'biolens-quiet-measured-source/1','sha256':'b'*64,'files':20}
        candidate={**previous,'sha256':'a'*64}
        record={'schema':'biolens-quiet-native44-prepared/1','commit':'b'*40,'quietNativeOnly':True,'captureStarted':False}
        raw=json.dumps(record).encode()
        descriptor=(directory.name,'b'*40,runner.hashlib.sha256(raw).hexdigest())
        with patch.object(runner,'LEGACY_PREPARED44',descriptor),patch.object(pathlib.Path,'glob',return_value=[directory]),patch.object(pathlib.Path,'exists',lambda path:path.name=='prepared.json'),patch.object(runner.base,'safe'),patch.object(runner,'measured_source_identity',side_effect=lambda commit:candidate if commit==runner.COMMIT else previous),patch.object(runner.base,'raw',return_value=raw):
            self.assertEqual(runner.reject_prior_quiet_attempt(),candidate)
            for altered in (raw+b' ',json.dumps({**record,'commit':'c'*40}).encode(),json.dumps({**record,'captureStarted':True}).encode()):
                with patch.object(runner.base,'raw',return_value=altered),self.assertRaises(ValueError):runner.reject_prior_quiet_attempt()
            with patch.object(runner,'LEGACY_PREPARED44',('different-name',*descriptor[1:])),self.assertRaises(ValueError):runner.reject_prior_quiet_attempt()
            with patch.object(runner,'measured_source_identity',return_value=previous),self.assertRaisesRegex(ValueError,'docs-only reroll'):runner.reject_prior_quiet_attempt()
            def conflicting(path):return json.dumps({'commit':'c'*40}).encode()if path.name=='capture-start.json'else raw
            with patch.object(pathlib.Path,'exists',lambda path:path.name!='preflight.json'),patch.object(runner.base,'raw',side_effect=conflicting),self.assertRaisesRegex(ValueError,'contradict'):runner.reject_prior_quiet_attempt()

    def test_prepared_history_cannot_contradict_started_runtime(self):
        directory=pathlib.Path('v4-quiet-native-started-v1')
        previous={'schema':'biolens-quiet-measured-source/1','sha256':'b'*64,'files':20}
        candidate={**previous,'sha256':'a'*64}
        def raw(path):
            return json.dumps({'commit':'b'*40}if path.name=='capture-start.json'else {'schema':'biolens-quiet-native-prepared/1','commit':'c'*40,'measuredSourceIdentity':previous}).encode()
        with patch.object(pathlib.Path,'glob',return_value=[directory]),patch.object(pathlib.Path,'exists',lambda path:path.name!='preflight.json'),patch.object(runner.base,'safe'),patch.object(runner,'measured_source_identity',side_effect=lambda commit:candidate if commit==runner.COMMIT else previous),patch.object(runner.base,'raw',side_effect=raw):
            with self.assertRaisesRegex(ValueError,'contradict'):runner.reject_prior_quiet_attempt()

    def test_unresolvable_or_incomplete_historical_metadata_fails_closed(self):
        directory=pathlib.Path('v4-quiet-old-v1')
        for raw in (b'{}',b'{"runtimeCommit":"short"}',b'[]'):
            with self.subTest(raw=raw),patch.object(pathlib.Path,'glob',return_value=[directory]),patch.object(pathlib.Path,'exists',return_value=True),patch.object(runner.base,'safe'),patch.object(runner.base,'git',return_value=self.tree()),patch.object(runner.base,'raw',return_value=raw):
                with self.assertRaises(ValueError):runner.reject_prior_quiet_attempt()
        runner._measured_identities.clear()
        with patch.object(pathlib.Path,'glob',return_value=[directory]),patch.object(pathlib.Path,'exists',return_value=False),patch.object(runner.base,'safe'),patch.object(runner.base,'git',return_value=self.tree()):
            with self.assertRaisesRegex(ValueError,'lacks resolvable'):runner.reject_prior_quiet_attempt()
        runner._measured_identities.clear()
        with patch.object(runner.base,'git',side_effect=ValueError('Missing historical Git object')):
            with self.assertRaisesRegex(ValueError,'Missing historical'):runner.measured_source_identity('b'*40)
        with patch.object(runner.base,'git',return_value='100644 blob '+'1'*40+'\tsrc/App.jsx\0'):
            with self.assertRaisesRegex(ValueError,'Incomplete'):runner.measured_source_identity('b'*40)

    def test_measured_identity_ignores_commit_and_tree_order_but_not_file_blob(self):
        rows=self.tree().split('\0');reversed_tree='\0'.join(reversed([row for row in rows if row]))+'\0'
        with patch.object(runner.base,'git',side_effect=[self.tree(),reversed_tree,self.tree('3'*40)])as git:
            original=runner.measured_source_identity('a'*40)
            self.assertEqual(original,runner.measured_source_identity('b'*40))
            self.assertNotEqual(original,runner.measured_source_identity('c'*40))
            original['sha256']='changed caller object'
            self.assertNotEqual(original,runner.measured_source_identity('a'*40))
            self.assertEqual(git.call_count,3)

    def test_root_html_is_required_measured_input_and_changes_identity(self):
        self.assertIn('index.html',runner.base.CLOSURE);self.assertIn('index.html',runner.MEASURED_PATHS)
        with patch.object(runner.base,'git',side_effect=[self.tree(),self.tree(html_blob='3'*40)]):
            self.assertNotEqual(runner.measured_source_identity('a'*40),runner.measured_source_identity('b'*40))
        missing='\0'.join(row for row in self.tree().split('\0')if row and not row.endswith('\tindex.html'))+'\0'
        with patch.object(runner.base,'git',return_value=missing):
            with self.assertRaisesRegex(ValueError,'Incomplete'):runner.measured_source_identity('c'*40)

    def cpu_mode(self):
        runner.configure_expectations(SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172,cpu_diagnostic=True))

    def cpu_evidence(self):
        profile={'startTime':1000000,'endTime':2000000,'nodes':[{'id':1,'callFrame':{'functionName':'root'},'children':[2]},{'id':2,'callFrame':{'functionName':'ordinaryApplicationFrame'}}],'samples':[2,2,2],'timeDeltas':[1000,-10,999010]}
        observation=self.observations();observation['assets']=['http://127.0.0.1:3114/assets/example.js']
        for index,operation in enumerate(observation['operations']):operation['entries'][0].update(startTime=10+index*20,processingStart=10+index*20+.2,processingEnd=10+index*20+.4)
        observation['cpuInstrumentation']={'enabled':True,'targetCertification':False,'samplingIntervalUs':1000,'clockAnchor':{'browserBeforeStartMs':0,'browserAfterStartMs':1,'browserBeforeStopMs':1000,'browserAfterStopMs':1001,'profileStartUs':1000000,'profileEndUs':2000000,'markers':[{'phase':'before','functionName':'biolensCpuClockBeforeWorkload','browserBeforeMs':1.1,'browserAfterMs':1.2},{'phase':'after','functionName':'biolensCpuClockAfterWorkload','browserBeforeMs':999,'browserAfterMs':999.1}]}}
        import base64
        attachments=[{'name':'main-thread-cpu-profile','body':base64.b64encode(json.dumps(profile).encode()).decode()}]
        return profile,observation,attachments

    def test_cpu_mode_typed_plan_is_disjoint_and_reset_does_not_leak_to_quiet(self):
        quiet=self.plan();self.cpu_mode();cpu={**self.plan(),**{key:runner.mode_contract()[key]for key in ('schema','approvedFor')}}
        self.assertIs(runner.validate_plan(cpu),cpu);self.assertTrue(cpu['captureName'].startswith('v4-cpu-diagnostic-'))
        with self.assertRaises(ValueError):runner.validate_plan(quiet)
        for key in ('schema','approvedFor','captureName'):
            with self.subTest(key=key),self.assertRaises(ValueError):runner.validate_plan({**cpu,key:quiet[key]})
        runner.configure_expectations(SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172))
        self.assertFalse(runner.CPU_DIAGNOSTIC);self.assertIs(runner.validate_plan(quiet),quiet)
        with self.assertRaises(ValueError):runner.validate_plan(cpu)
        with patch.object(runner.base,'configure_runtime')as runtime,self.assertRaises(ValueError):
            runner.configure(SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172,cpu_diagnostic=1))
        runtime.assert_not_called()

    def test_cpu_environment_only_cpu_and_prepared_start_result_modes_are_exact(self):
        self.cpu_mode();original={key:'1'for key in runner.policy.TOUCHED};env=runner.environment(original,pathlib.Path('capture'),pathlib.Path('python.exe'),pathlib.Path('report'))
        self.assertEqual({key:env.get(key)for key in runner.policy.SWITCHES},{key:'1'if key=='BIOLENS_CPU_PROFILE'else None for key in runner.policy.SWITCHES});self.assertTrue(all(value=='1'for value in original.values()))
        prepared={'schema':runner.mode_contract()['preparedSchema'],'captureStarted':False,'environment':env,**runner.mode_fields()};runner.validate_prepared_mode(prepared)
        for mutation in ({'schema':'biolens-quiet-native-prepared/1'},{'quietNativeOnly':True},{'cpuDiagnosticOnly':False},{'strictAcceptance':True},{'captureStarted':True}):
            with self.subTest(mutation=mutation),self.assertRaises(ValueError):runner.validate_prepared_mode({**prepared,**mutation})
        for mutation in ({'BIOLENS_CPU_PROFILE':None},{'BIOLENS_PHASE_TRACE':'1'},{'BIOLENS_ACK_MODE':'legacy-full-snapshot'},{'BIOLENS_BENCHMARK_STRAND':'reverse'}):
            with self.assertRaises(ValueError):runner.validate_prepared_mode({**prepared,'environment':{**env,**mutation}})
        runner.validate_mode_record(runner.mode_fields())
        with self.assertRaises(ValueError):runner.validate_mode_record({'quietNativeOnly':True})
        cpu_record=runner.mode_fields();runner.configure_expectations(SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172))
        with self.assertRaises(ValueError):runner.validate_mode_record(cpu_record)
        with self.assertRaises(ValueError):runner.validate_owned_result_mode(cpu_record)
        with self.assertRaises(ValueError):runner.validate_prepared_mode(prepared)

    def test_cpu_profile_signed_deltas_and_absent_named_stacks_use_cdp_fallback(self):
        profile,observation,attachments=self.cpu_evidence();details=runner.validate_cpu_profile(attachments,observation)
        self.assertEqual(profile['timeDeltas'],[1000,-10,999010]);self.assertTrue(details['signedDeltasPreserved']);self.assertFalse(details['namedStackSamplesRequired']);self.assertEqual(details['cdpClockOffsetMs'],[999,1000]);self.assertEqual(details['browserWorkloadWindowMs'],[1.2,999])
        runner.validate_observation(observation,cpu_diagnostic=True)
        with self.assertRaises(ValueError):runner.validate_observation(observation)
        with self.assertRaises(ValueError):runner.validate_observation(self.observations(),cpu_diagnostic=True)
        for key in ('phaseInstrumentation','timelineInstrumentation','commitInstrumentation'):
            with self.assertRaises(ValueError):runner.validate_observation({**observation,key:{'enabled':True}},cpu_diagnostic=True)

    def test_cpu_profile_rejects_incomplete_unknown_oversized_and_invalid_clock_tree(self):
        import base64
        profile,observation,attachments=self.cpu_evidence()
        for mutation in ('missing','incomplete','unknown','samples','signed_nan','outside','node','cycle','truncated','anchor','markers','clock'):
            p=copy.deepcopy(profile);o=copy.deepcopy(observation);a=copy.deepcopy(attachments)
            if mutation=='missing':a=[]
            elif mutation=='incomplete':a.append({'name':'main-thread-cpu-profile-incomplete','body':'e30='})
            elif mutation=='unknown':a.append({'name':'cpu-profile-capture-unknown','body':'e30='})
            elif mutation=='samples':p['timeDeltas'].pop()
            elif mutation=='signed_nan':p['timeDeltas'][0]=float('nan')
            elif mutation=='outside':p['timeDeltas'][0]=-1
            elif mutation=='node':p['samples'][0]=999
            elif mutation=='cycle':p['nodes'][1]['children']=[1]
            elif mutation=='truncated':p['truncated']=True
            elif mutation=='anchor':o['cpuInstrumentation']['clockAnchor'].pop('browserBeforeStartMs')
            elif mutation=='markers':o['cpuInstrumentation']['clockAnchor']['markers'].pop()
            else:o['cpuInstrumentation']['clockAnchor'].update(browserBeforeStopMs=2000,browserAfterStopMs=2001)
            if mutation not in ('missing','incomplete','unknown'):a=[{'name':'main-thread-cpu-profile','body':base64.b64encode(json.dumps(p).encode()).decode()}]
            with self.subTest(mutation=mutation),self.assertRaises(ValueError):runner.validate_cpu_profile(a,o)
        with self.assertRaises(ValueError):runner.validate_cpu_profile([{'name':'main-thread-cpu-profile','body':'A'*(24*1024*1024+1)}],observation)
        for key in ('startTime','processingStart','processingEnd'):
            bad=copy.deepcopy(observation);bad['operations'][0]['entries'][0].pop(key)
            with self.subTest(event_field=key),self.assertRaises(ValueError):runner.validate_observation(bad,cpu_diagnostic=True)

    def test_cpu_owned_job_rejects_conflicting_result_mode_and_retains_cleanup(self):
        self.cpu_mode();env=runner.environment({},pathlib.Path('capture'),pathlib.Path('python.exe'),pathlib.Path('report'));receipts=[]
        fake=SimpleNamespace(run_owned=lambda *args:{'exitCode':0,'timedOut':False,'ownedJobActiveProcessesAfterCleanup':0,'quietNativeOnly':True})
        with patch.object(runner.base,'load',return_value=fake),patch.object(runner.base,'publish',side_effect=lambda path,value:receipts.append(value)),self.assertRaisesRegex(ValueError,'mode mismatch'):runner.owned([],None,env,None,None,360)
        self.assertTrue(receipts[0]['modeMismatch']);self.assertEqual(receipts[0]['ownedJobActiveProcessesAfterCleanup'],0)

    def test_cpu_marker_order_and_all_operation_coverage_are_required_with_quantized_finish(self):
        profile,observation,attachments=self.cpu_evidence()
        for mutation in ('before_start','overlap','after_stop','early_operation','late_processing','late_finish','truncated_operations'):
            value=copy.deepcopy(observation);anchor=value['cpuInstrumentation']['clockAnchor']
            if mutation=='before_start':anchor['markers'][0]['browserBeforeMs']=.5
            elif mutation=='overlap':anchor['markers'][1]['browserBeforeMs']=1.15
            elif mutation=='after_stop':anchor['markers'][1]['browserAfterMs']=1001
            elif mutation=='early_operation':value['operations'][0]['entries'][0].update(startTime=0,processingStart=.1,processingEnd=.2)
            elif mutation=='late_processing':value['operations'][-1]['entries'][0]['processingEnd']=1000
            elif mutation=='late_finish':value['operations'][-1]['duration']=220;value['operations'][-1]['entries'][0]['duration']=220
            else:value['operations'].pop()
            with self.subTest(mutation=mutation),self.assertRaises(ValueError):runner.validate_cpu_profile(attachments,value)
        # Browser duration may put the nominal finish four milliseconds after
        # the after-marker; retain it when the documented completion interval
        # still intersects the actual bracket. This is not a latency threshold.
        last=observation['operations'][-1];last['entries'][0].update(startTime=791,processingStart=791.2,processingEnd=791.4,duration=212);last['duration']=212
        details=runner.validate_cpu_profile(attachments,observation);self.assertEqual(details['operationCompletionQuantizationMs'],4)

    def timeline_mode(self):
        runner.configure_expectations(SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172,timeline_diagnostic=True))

    def timeline_evidence(self):
        import base64
        observation=self.observations();observation['assets']=['http://127.0.0.1:3114/assets/example.js']
        observation['calibrationBefore']['entries']=[{'processingEnd':10}]
        observation['calibrationAfter']['entries']=[{'startTime':4500}]
        marks=[]
        def mark(name,time):marks.append({'name':name,'ts':(50000+time)*1000,'pid':1,'tid':2,'ph':'R','cat':'blink.user_timing'})
        mark('biolens-workload:begin',50)
        for index,operation in enumerate(observation['operations']):
            began=100+index*100;operation.update(began=began,verifiedAt=began+70)
            operation['events'][0]['startTime']=began+1
            operation['entries'][0].update(startTime=began+1,processingStart=began+1.2,processingEnd=began+1.4)
            for phase,time in (('begin',began+.1),('trusted-event',began+1.5),('visible-verified',began+70.1)):mark('biolens-operation:'+operation['id']+':'+phase,time)
        mark('biolens-workload:end',4100)
        trace={'traceEvents':marks}
        metadata={'enabled':True,'targetCertification':False,'combinedPhaseDiagnostic':False,'categories':['devtools.timeline','blink.user_timing','input','latencyInfo','disabled-by-default-devtools.timeline','disabled-by-default-devtools.timeline.frame'],'maxBytes':20*1024*1024,'bytes':0,'truncated':False,'eof':True,'incompleteWorkload':False,'captureError':None,'complete':True,'dataLossOccurred':False}
        def attachments():
            raw=json.dumps(trace).encode();metadata['bytes']=len(raw);observation['timelineInstrumentation']=copy.deepcopy(metadata)
            return [{'name':name,'contentType':'application/json','body':base64.b64encode(body).decode()}for name,body in (('browser-timeline-trace',raw),('browser-timeline-capture-metadata',json.dumps(metadata).encode()))]
        return trace,observation,metadata,attachments

    def test_timeline_mode_is_exclusive_typed_and_all_other_seven_flags_off(self):
        quiet=self.plan();self.timeline_mode();timeline={**self.plan(),**{key:runner.mode_contract()[key]for key in ('schema','approvedFor')}}
        runner.validate_plan(timeline);self.assertTrue(runner.CAPTURE_NAME.startswith('v4-timeline-diagnostic-'))
        env=runner.environment({key:'1'for key in runner.policy.TOUCHED},pathlib.Path('capture'),pathlib.Path('python.exe'),pathlib.Path('report'))
        self.assertEqual({key:env.get(key)for key in runner.policy.SWITCHES},{key:'1'if key=='BIOLENS_TIMELINE_TRACE'else None for key in runner.policy.SWITCHES})
        prepared={'schema':runner.mode_contract()['preparedSchema'],'captureStarted':False,'environment':env,**runner.mode_fields()};runner.validate_prepared_mode(prepared)
        for key in runner.policy.SWITCHES:
            bad={**env,key:None if key=='BIOLENS_TIMELINE_TRACE'else '1'}
            with self.subTest(flag=key),self.assertRaises(ValueError):runner.validate_mode_environment(bad)
        for mutation in ({'cpuDiagnosticOnly':True},{'quietNativeOnly':True},{'strictAcceptance':True},{'timelineDiagnosticOnly':False}):
            with self.subTest(mutation=mutation),self.assertRaises(ValueError):runner.validate_prepared_mode({**prepared,**mutation})
        with self.assertRaises(ValueError):runner.validate_plan(quiet)
        self.cpu_mode()
        with self.assertRaises(ValueError):runner.validate_plan(timeline)
        with self.assertRaises(ValueError):runner.validate_mode_record(prepared)
        runner.configure_expectations(SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172))
        self.assertFalse(runner.TIMELINE_DIAGNOSTIC);runner.validate_plan(quiet)
        with self.assertRaises(ValueError):runner.validate_owned_result_mode(prepared)
        for values in ({'cpu_diagnostic':True,'timeline_diagnostic':True},{'timeline_diagnostic':1}):
            with patch.object(runner.base,'configure_runtime')as runtime,self.assertRaises(ValueError):runner.configure(SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172,**values))
            runtime.assert_not_called()

    def test_timeline_complete_real_mark_contract_and_conservative_clock_bounds(self):
        trace,observation,metadata,encode=self.timeline_evidence();attachments=encode()
        runner.validate_observation(observation,timeline_diagnostic=True)
        details=runner.validate_timeline(attachments,observation)
        self.assertEqual(details['originalMarks'],122);self.assertEqual(details['traceBytes'],metadata['bytes'])
        low,high=details['inferredTraceClockOffsetMs'];self.assertLessEqual(low,50000);self.assertGreaterEqual(high,50000);self.assertLess(low,high)
        for cpu,timeline in ((False,False),(True,False),(True,True)):
            with self.subTest(cpu=cpu,timeline=timeline),self.assertRaises(ValueError):runner.validate_observation(observation,cpu_diagnostic=cpu,timeline_diagnostic=timeline)

    def test_timeline_rejects_incomplete_stream_extra_diagnostics_and_caps(self):
        for key,value in (('complete',False),('truncated',True),('eof',False),('dataLossOccurred',True),('incompleteWorkload',True),('captureError','failed'),('maxBytes',21*1024*1024),('combinedPhaseDiagnostic',True),('compositor',{})):
            trace,observation,metadata,encode=self.timeline_evidence();metadata[key]=value
            with self.subTest(key=key),self.assertRaises(ValueError):runner.validate_timeline(encode(),observation)
        for name in ('browser-timeline-trace-partial','browser-timeline-unknown','main-thread-cpu-profile','input-phase-observations','component-commit-observations','arbitrary-extra'):
            trace,observation,metadata,encode=self.timeline_evidence();attachments=encode()+[{'name':name,'body':'e30='}]
            with self.subTest(name=name),self.assertRaises(ValueError):runner.validate_timeline(attachments,observation)
        trace,observation,metadata,encode=self.timeline_evidence();attachments=encode();attachments[0]['body']='A'*(4*((20*1024*1024+2)//3)+1)
        with self.assertRaises(ValueError):runner.validate_timeline(attachments,observation)
        trace,observation,metadata,encode=self.timeline_evidence();attachments=encode();observation['timelineInstrumentation']['bytes']+=1
        with self.assertRaises(ValueError):runner.validate_timeline(attachments,observation)

    def test_timeline_rejects_missing_duplicate_unknown_outside_and_misordered_marks(self):
        for mutation in ('missing','duplicate','unknown','order','outside','thread','timestamp','operation','clock','calibration'):
            trace,observation,metadata,encode=self.timeline_evidence();marks=trace['traceEvents']
            if mutation=='missing':marks.pop(3)
            elif mutation=='duplicate':marks.append(copy.deepcopy(marks[3]))
            elif mutation=='unknown':marks[3]['name']='biolens-operation:invented:visible-verified'
            elif mutation=='order':marks[1]['ts'],marks[2]['ts']=marks[2]['ts'],marks[1]['ts']
            elif mutation=='outside':marks[0]['ts']=marks[-1]['ts']+1
            elif mutation=='thread':marks[3]['tid']=3
            elif mutation=='timestamp':marks[3]['ts']=None
            elif mutation=='operation':observation['operations'][0]['entries'][0]['processingEnd']=5000
            elif mutation=='clock':
                for event in marks[4:7]:event['ts']+=4000000
            else:observation['calibrationAfter']['entries']=[]
            with self.subTest(mutation=mutation),self.assertRaises(ValueError):runner.validate_timeline(encode(),observation)

    def phase_mode(self):
        runner.configure_expectations(SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172,phase_diagnostic=True))

    def phase_evidence(self):
        import base64
        _,observation,_=self.cpu_evidence();observation.pop('cpuInstrumentation');observation['instrumented']=True
        event_types=('keydown','beforeinput','input','keyup')
        phase={'enabled':True,'attributionComplete':True,'combinedTimelineDiagnostic':False,'targetCertification':False,'incomplete':False,'installedListeners':8,'limitPerType':1000,'droppedErrors':0,'errors':[],'startedAt':0,'workloadStartedAt':1,'endedAt':1000,'timeOrigin':100000,'listenerTimeMs':1,'listenersCalled':0,'events':{kind:[]for kind in event_types},'dropped':{kind:0 for kind in event_types},'setupSummary':{'startedAt':0,'endedAt':1}}
        runtime={'enabled':False,'records':[],'counts':{},'dropped':{},'errors':[],'retention':'first 1000 records per type; later records counted as dropped'};phase['runtime']=runtime
        def row(kind,**fields):
            runtime['counts'][kind]=runtime['counts'].get(kind,0)+1
            runtime['records'].append({'type':kind,'index':runtime['counts'][kind],**fields})
        native_id=0
        for operation in observation['operations']:
            timestamp=operation['entries'][0]['startTime']
            operation.update(began=timestamp-.5,verifiedAt=timestamp+10);operation['events'][0].update(startTime=timestamp,name='keydown'if '-key-'in operation['id']else 'click')
            for component in ('App','GenomeScene','InlineSequenceEditor','AutomaticAnalysis'):
                row('render',component=component,instance='main',operationId=operation['id'],start=timestamp+1,end=timestamp+1.5,duration=.5)
                row('commit',component=component,instance='main',operationId=operation['id'],time=timestamp+2)
            if '-key-'in operation['id']:
                for kind in event_types:
                    native_id+=1
                    for edge,at,event_phase in (('capture',timestamp+.1,1),('bubble',timestamp+.5,3)):
                        phase['events'][kind].append({'id':native_id,'type':kind,'phase':edge,'eventPhase':event_phase,'at':at,'eventTime':timestamp,'trusted':True,'editorTarget':True,'defaultPrevented':False,'operationId':operation['id']});phase['listenersCalled']+=1
        row('worker',requestId=1,operationId=None,mainReceive=900,workerTimeOrigin=100100,received=1,computeStart=2,computeEnd=4,postStart=5,duration=2)
        row('publication',operationId=None,time=910,stage='enqueue')
        def encode():
            observation['phaseInstrumentation']=copy.deepcopy(phase)
            return [{'name':'input-phase-observations','contentType':'application/json','body':base64.b64encode(json.dumps(phase).encode()).decode()}]
        return phase,observation,encode

    def test_phase_only_mode_cross_mode_records_and_original_eight_flags(self):
        quiet=self.plan();self.phase_mode();plan={**self.plan(),**{key:runner.mode_contract()[key]for key in ('schema','approvedFor')}};runner.validate_plan(plan)
        self.assertTrue(runner.CAPTURE_NAME.startswith('v4-phase-diagnostic-'))
        env=runner.environment({key:'1'for key in runner.policy.TOUCHED},pathlib.Path('capture'),pathlib.Path('python.exe'),pathlib.Path('report'))
        self.assertEqual({key:env.get(key)for key in runner.policy.SWITCHES},{key:'1'if key=='BIOLENS_PHASE_TRACE'else None for key in runner.policy.SWITCHES})
        prepared={'schema':runner.mode_contract()['preparedSchema'],'captureStarted':False,'environment':env,**runner.mode_fields()};runner.validate_prepared_mode(prepared)
        for key in runner.policy.SWITCHES:
            with self.subTest(flag=key),self.assertRaises(ValueError):runner.validate_mode_environment({**env,key:None if key=='BIOLENS_PHASE_TRACE'else '1'})
        for mutation in ({'cpuDiagnosticOnly':True},{'timelineDiagnosticOnly':True},{'quietNativeOnly':True},{'strictAcceptance':True},{'phaseDiagnosticOnly':False}):
            with self.subTest(mutation=mutation),self.assertRaises(ValueError):runner.validate_prepared_mode({**prepared,**mutation})
        for configure in (self.cpu_mode,self.timeline_mode,lambda:runner.configure_expectations(SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172))):
            configure()
            with self.assertRaises(ValueError):runner.validate_plan(plan)
            with self.assertRaises(ValueError):runner.validate_owned_result_mode(prepared)
        runner.validate_plan(quiet);self.assertFalse(runner.PHASE_DIAGNOSTIC)
        for values in ({'phase_diagnostic':True,'cpu_diagnostic':True},{'phase_diagnostic':True,'timeline_diagnostic':True},{'phase_diagnostic':1}):
            with patch.object(runner.base,'configure_runtime')as runtime,self.assertRaises(ValueError):runner.configure(SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172,**values))
            runtime.assert_not_called()

    def test_phase_only_complete_rows_preserve_all40_untagged_and_separate_worker_clock(self):
        phase,observation,encode=self.phase_evidence();attachments=encode();runner.validate_observation(observation,phase_diagnostic=True)
        details=runner.validate_phase(attachments,observation)
        self.assertEqual(details['retentionPerType'],1000);self.assertEqual(details['runtimeCounts']['render'],160);self.assertEqual(details['untaggedRuntimeRows'],2);self.assertEqual(details['inputEventRows'],160);self.assertEqual(details['unpairedNativeEventIds'],0)
        # A missing bubble can legitimately mean stopped propagation. It is
        # retained as unknown, not invented as zero handler CPU or lost rows.
        phase['events']['keydown'].pop();phase['listenersCalled']-=1
        self.assertEqual(runner.validate_phase(encode(),observation)['unpairedNativeEventIds'],1)
        for values in ({},{'cpu_diagnostic':True},{'timeline_diagnostic':True},{'phase_diagnostic':True,'cpu_diagnostic':True}):
            with self.subTest(mode=values),self.assertRaises(ValueError):runner.validate_observation(observation,**values)

    def test_phase_only_rejects_caps_drops_errors_partial_combination_and_extra_attachments(self):
        for mutation in ('incomplete','combined','error','runtime-error','runtime-drop','event-drop','limit','count','duplicate','clock','unknown-operation','no-summary'):
            phase,observation,encode=self.phase_evidence()
            if mutation=='incomplete':phase['incomplete']=True
            elif mutation=='combined':phase['combinedTimelineDiagnostic']=True
            elif mutation=='error':phase['errors']=['failed']
            elif mutation=='runtime-error':phase['runtime']['errors']=['failed']
            elif mutation=='runtime-drop':phase['runtime']['dropped']['render']=1
            elif mutation=='event-drop':phase['dropped']['keydown']=1
            elif mutation=='limit':phase['limitPerType']=1001
            elif mutation=='count':phase['runtime']['counts']['render']=1001
            elif mutation=='duplicate':phase['runtime']['records'][1]['index']=0
            elif mutation=='clock':phase['runtime']['records'][0]['start']=-1
            elif mutation=='unknown-operation':phase['runtime']['records'][0]['operationId']='invented'
            else:phase.pop('setupSummary')
            with self.subTest(mutation=mutation),self.assertRaises(ValueError):runner.validate_phase(encode(),observation)
        for name in ('input-phase-partial','browser-timeline-trace','main-thread-cpu-profile','component-commit-observations'):
            phase,observation,encode=self.phase_evidence()
            with self.subTest(name=name),self.assertRaises(ValueError):runner.validate_phase(encode()+[{'name':name,'body':'e30='}],observation)
        phase,observation,encode=self.phase_evidence();attachments=encode();attachments[0]['body']='A'*(4*((8*1024*1024+2)//3)+1)
        with self.assertRaises(ValueError):runner.validate_phase(attachments,observation)

    def test_phase_only_rejects_retained_record_gaps_count_mismatch_and_input_duplicates(self):
        for mutation in ('record-gap','count-gap','input-duplicate','input-order','phase-mismatch','missing-operation'):
            phase,observation,encode=self.phase_evidence()
            if mutation=='record-gap':phase['runtime']['records'].pop(0)
            elif mutation=='count-gap':phase['listenersCalled']+=1
            elif mutation=='input-duplicate':phase['events']['keydown'].append(copy.deepcopy(phase['events']['keydown'][0]));phase['listenersCalled']+=1
            elif mutation=='input-order':phase['events']['keydown'][1]['at']=phase['events']['keydown'][0]['at']-.1
            elif mutation=='missing-operation':observation['operations'].pop(0)
            attachments=encode()
            if mutation=='phase-mismatch':observation['phaseInstrumentation']['listenerTimeMs']+=1
            with self.subTest(mutation=mutation),self.assertRaises(ValueError):
                runner.validate_observation(observation,phase_diagnostic=True);runner.validate_phase(attachments,observation)

    def test_phase_only_exact_operation_association_and_native_timestamp_not_duration(self):
        for mutation in ('retag-render','retag-commit','retag-input','pair-owner','pair-target','event-phase','missing-capture','native-window','render-after','quantized-not-native'):
            phase,observation,encode=self.phase_evidence()
            if mutation=='retag-render':phase['runtime']['records'][0]['operationId']='Studio-key-1'
            elif mutation=='retag-commit':phase['runtime']['records'][1]['operationId']='Studio-key-1'
            elif mutation=='retag-input':phase['events']['keydown'][0]['operationId']='Studio-key-1'
            elif mutation=='pair-owner':phase['events']['keydown'][1]['operationId']=None
            elif mutation=='pair-target':phase['events']['keydown'][1]['editorTarget']=False
            elif mutation=='event-phase':phase['events']['keydown'][0]['eventPhase']=3
            elif mutation=='missing-capture':phase['events']['keydown'].pop(0);phase['listenersCalled']-=1
            elif mutation=='native-window':observation['operations'][0]['events'][0]['startTime']=100
            elif mutation=='render-after':phase['runtime']['records'][0].update(start=21,end=21.5)
            else:phase['events']['keydown'][0]['eventTime']=observation['operations'][0]['duration']
            with self.subTest(mutation=mutation),self.assertRaises(ValueError):runner.validate_phase(encode(),observation)
        phase,observation,encode=self.phase_evidence()
        worker=next(row for row in phase['runtime']['records']if row['type']=='worker');worker['operationId']='Studio-key-0'
        self.assertGreater(worker['mainReceive'],observation['operations'][0]['verifiedAt'])
        self.assertEqual(runner.validate_phase(encode(),observation)['runtimeCounts']['worker'],1,'Late origin-tagged worker preserved, not forced into synchronous operation window')
        # Entry timestamps/durations are not the authority for native capture
        # matching: the original event object owns that exact native timestamp.
        observation['operations'][0]['entries'][0]['startTime']+=.01
        runner.validate_phase(encode(),observation)

    def capture_flow(self,cpu=True,mutation=None,timeline=False,phase=False):
        import base64
        if phase:self.phase_mode()
        elif timeline:self.timeline_mode()
        elif cpu:self.cpu_mode()
        else:runner.configure_expectations(SimpleNamespace(expected_commit='a'*40,expected_full_cases=691,expected_full_files=172))
        profile,observation,attachments=self.cpu_evidence()
        if phase:
            phase_data,observation,encode=self.phase_evidence();attachments=encode()
            if mutation=='phase':attachments.append({'name':'input-phase-partial','body':'e30='})
        elif timeline:
            trace,observation,metadata,encode=self.timeline_evidence();attachments=encode()
            if mutation=='timeline':attachments.append({'name':'browser-timeline-trace-partial','body':'e30='})
        elif not cpu:observation=self.observations();observation['assets']=['http://127.0.0.1:3114/assets/example.js'];attachments=[]
        if mutation=='profile':attachments.append({'name':'main-thread-cpu-profile-incomplete','body':'e30='})
        if mutation=='asset':observation['assets']=['http://127.0.0.1:3114/assets/unpinned.js']
        if mutation=='window':observation['operations'][-1]['entries'][0]['processingEnd']=1000
        attachments.append({'name':'event-timing-observations','body':base64.b64encode(json.dumps(observation).encode()).decode()})
        report={'specs':[{'tests':[{'results':[{'status':'passed','retry':0,'attachments':attachments}]}]}]}
        args=SimpleNamespace(plan_sha256='a'*64,prepared_sha256='b'*64);capture=pathlib.Path('synthetic-cpu');identity={'sha256':'c'*64};env=runner.environment({},capture,pathlib.Path('python.exe'),capture/'native-discovery.json')
        prepared={'schema':runner.mode_contract()['preparedSchema'],'rootPlanSha256':args.plan_sha256,'commit':runner.COMMIT,'captureStarted':False,**runner.mode_fields(),'environment':env,'measuredSourceIdentity':identity,'source':{},'dependencies':{},'fullDiscoverySha256':'f'*64,'nativeDiscoverySha256':'f'*64,'selectedId':'native-id','historicalAttribution':None}
        def raw(path,*unused):return json.dumps(prepared if path.name=='prepared.json'else report if path.name=='native-report.json'else {}).encode()
        published=[];result={'exitCode':0,'timedOut':False,'ownedJobActiveProcessesAfterCleanup':0,**(runner.mode_fields()if cpu or timeline or phase else {})}
        if mutation=='result':result['quietNativeOnly']=True
        if mutation=='cleanup':result['ownedJobActiveProcessesAfterCleanup']=1
        with patch.object(runner,'configure'),patch.object(runner,'HISTORICAL_ATTRIBUTION',None),patch.object(runner,'verify',return_value=({},capture,{'files':{'assets/example.js':{}}},{})),patch.object(runner.base,'raw',side_effect=raw),patch.object(runner.base,'sha',side_effect=lambda path:args.prepared_sha256 if path.name=='prepared.json'else 'f'*64),patch.object(runner.base,'validate_prepared_runtime'),patch.object(runner.base,'validate_snapshot_dependencies'),patch.object(runner.base,'verify_source',return_value={}),patch.object(runner.base,'verify_dist'),patch.object(runner.base,'dependency_identity',return_value=('node.exe',pathlib.Path('python.exe'),{})),patch.object(runner.base,'port_clear'),patch.object(runner,'measured_source_identity',return_value=identity),patch.object(runner,'reject_prior_quiet_attempt',side_effect=AssertionError('CPU cannot bypass/reuse quiet acceptance')if cpu else None,return_value=identity)as history,patch.object(runner.policy,'validate_manifests'),patch.object(runner.policy,'manifest',return_value=[('native-id',runner.policy.CASE,runner.policy.TITLE)]),patch.object(pathlib.Path,'exists',return_value=False),patch.object(runner,'owned',return_value=result)as owned,patch.object(runner.base,'publish',side_effect=lambda path,value:published.append((path.name,value))):
            if mutation:
                with self.assertRaises(ValueError):runner.capture_once(args)
            else:runner.capture_once(args)
        self.assertEqual(history.call_count,0 if cpu or timeline or phase else 1)
        return published,owned

    def test_cpu_actual_capture_control_flow_is_one_job_and_never_runs_quiet_gate(self):
        published,owned=self.capture_flow()
        self.assertEqual(owned.call_count,1);self.assertEqual(owned.call_args.args[-1],360);self.assertIn('--retries=0',owned.call_args.args[0]);self.assertIn('--trace=off',owned.call_args.args[0]);self.assertEqual([name for name,_ in published],['capture-start.json','cpu-diagnostic-validation.json'])
        for _,value in published:runner.validate_mode_record(value);self.assertFalse(value['strictAcceptance'])
        self.assertNotIn('strictDiscreteGatePassed',published[-1][1])

    def test_cpu_capture_failure_retained_without_quiet_acceptance_or_second_job(self):
        for mutation in ('profile','asset','result','cleanup','window'):
            with self.subTest(mutation=mutation):
                published,owned=self.capture_flow(mutation=mutation)
                self.assertEqual(owned.call_count,1);self.assertEqual([name for name,_ in published],['capture-start.json','capture-rejected.json'])
                for _,value in published:runner.validate_mode_record(value);self.assertFalse(value['strictAcceptance'])

    def test_original_quiet_capture_still_runs_gate_and_only_quiet_validation(self):
        published,owned=self.capture_flow(cpu=False)
        self.assertEqual(owned.call_count,2);self.assertEqual(owned.call_args.args[-1],30);self.assertTrue(str(owned.call_args.args[0][1]).endswith('check-event-timing-budget.mjs'))
        self.assertEqual([name for name,_ in published],['capture-start.json','quiet-validation.json']);self.assertTrue(published[-1][1]['strictDiscreteGatePassed'])
        self.assertNotIn('cpuDiagnosticOnly',published[0][1]);self.assertFalse(runner.CPU_DIAGNOSTIC)

    def test_timeline_actual_capture_control_flow_never_runs_quiet_gate(self):
        published,owned=self.capture_flow(cpu=False,timeline=True)
        self.assertEqual(owned.call_count,1);self.assertEqual(owned.call_args.args[-1],360)
        self.assertIn('--retries=0',owned.call_args.args[0]);self.assertIn('--trace=off',owned.call_args.args[0])
        self.assertEqual([name for name,_ in published],['capture-start.json','timeline-diagnostic-validation.json'])
        for _,value in published:runner.validate_mode_record(value);self.assertFalse(value['strictAcceptance'])
        self.assertNotIn('strictDiscreteGatePassed',published[-1][1])

    def test_timeline_actual_capture_rejection_retains_single_attempt(self):
        for mutation in ('timeline','asset','result','cleanup','window'):
            with self.subTest(mutation=mutation):
                published,owned=self.capture_flow(cpu=False,timeline=True,mutation=mutation)
                self.assertEqual(owned.call_count,1);self.assertEqual([name for name,_ in published],['capture-start.json','capture-rejected.json'])
                for _,value in published:runner.validate_mode_record(value)

    def test_phase_only_actual_capture_one_job_no_gate_and_no_quiet_validation(self):
        published,owned=self.capture_flow(cpu=False,phase=True)
        self.assertEqual(owned.call_count,1);self.assertEqual(owned.call_args.args[-1],360);self.assertIn('--retries=0',owned.call_args.args[0]);self.assertIn('--trace=off',owned.call_args.args[0])
        self.assertEqual([name for name,_ in published],['capture-start.json','phase-only-diagnostic-validation.json'])
        for _,value in published:runner.validate_mode_record(value);self.assertFalse(value['strictAcceptance'])
        self.assertNotIn('strictDiscreteGatePassed',published[-1][1])

    def test_phase_only_actual_rejection_retains_original_attempt_and_cleanup(self):
        for mutation in ('phase','asset','result','cleanup'):
            with self.subTest(mutation=mutation):
                published,owned=self.capture_flow(cpu=False,phase=True,mutation=mutation)
                self.assertEqual(owned.call_count,1);self.assertEqual([name for name,_ in published],['capture-start.json','capture-rejected.json'])
                for _,value in published:runner.validate_mode_record(value)

if __name__=='__main__':unittest.main()
