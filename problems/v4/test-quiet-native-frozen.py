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

if __name__=='__main__':unittest.main()
