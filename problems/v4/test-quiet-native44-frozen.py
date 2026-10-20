"""Pure policy fixtures only. No actual process, discovery, file or browser IO."""
import copy
import importlib.util
import pathlib
import unittest
from types import SimpleNamespace
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('quiet44_fixture',pathlib.Path(__file__).with_name('run-quiet-native44-frozen.py'))
runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)

class Tests(unittest.TestCase):
    def plan(self):
        return {'schema':'biolens-quiet-native44-root-plan/1','approvedFor':'one-original-native40-quiet-strict-gate','commit':runner.COMMIT,'baseline':runner.COMMIT,'captureName':runner.CAPTURE_NAME,'buildInventorySha256':'a'*64,'buildReceiptSha256':'b'*64,'fullDiscoverySha256':'c'*64,'fullCaseCount':691,'fullFileCount':172,'launcherSourceSha256':{name:'d'*64 for name in runner.CLOSURE},'nativeFixtureBlob':runner.policy.CURRENT_NATIVE_FIXTURE_BLOB}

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
        files={name:{'bytes':42,'sha256':'a'*64}for name in runner.DIST_PATHS};wasm=runner.policy.EMBEDDED_WASM
        files[wasm['path']]={key:wasm[key]for key in ('bytes','sha256')}
        value={'schema':'biolens-full-dist-inventory/1','buildSourceCommit':runner.COMMIT,'buildReceiptSha256':'b'*64,'files':files,'embeddedWasmAsset':dict(wasm)}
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

if __name__=='__main__':unittest.main()
