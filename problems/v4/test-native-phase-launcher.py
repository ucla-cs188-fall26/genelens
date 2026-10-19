"""Pure policy/guard fixtures. Never prepares, discovers or launches a process."""
import copy
import importlib.util
import pathlib
import unittest
from unittest.mock import patch

HERE=pathlib.Path(__file__).parent
def load(name):
    spec=importlib.util.spec_from_file_location('fixture_'+name.replace('-','_'),HERE/(name+'.py'))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module
policy=load('native-phase-plan');launcher=load('run-native-phase-frozen')

class Tests(unittest.TestCase):
    def plan(self):
        return {'schema':'biolens-native-phase-root-plan/1','approvedFor':'one-native40-phase-timeline-diagnostic-not-acceptance',
                'commit':'c'*40,'baseline':'b'*40,'captureName':'v4-phasetimeline-EXAMPLE-ccccccc-v1',
                'buildInventorySha256':'a'*64,'buildReceiptSha256':'d'*64,'fullDiscoverySha256':'e'*64,
                'fullCaseCount':536,'fullFileCount':127,
                'launcherSourceSha256':{n:'f'*64 for n in ('run-native-phase-frozen.py','native-phase-plan.py','native-phase-windows-job.py')}}
    def test_no_preparation_or_capture_authority_means_no_io_or_process(self):
        with patch.object(launcher.AUTHORITY,'PREPARE_PLAN_SHA256',None),patch.object(launcher.AUTHORITY,'CAPTURE_PREPARED_SHA256',None),patch.object(launcher,'raw',side_effect=AssertionError('IO reached')),patch.object(launcher.subprocess,'run',side_effect=AssertionError('Process reached')):
            with self.assertRaisesRegex(ValueError,'Preparation'): launcher.prepare()
            with self.assertRaisesRegex(ValueError,'Capture'): launcher.capture_once()

    def test_new_build_requires_explicit_baseline_and_manifest_authority(self):
        value=self.plan(); self.assertIs(policy.validate_plan(value,'b'*40,536,127),value)
        for build,cases,files in ((None,536,127),('x'*40,536,127),('b'*40,534,127),('b'*40,True,127),('b'*40,536,None)):
            with self.assertRaises(ValueError): policy.validate_plan(value,build,cases,files)
        changed={**value,'captureName':'../escape'}
        with self.assertRaises(ValueError): policy.validate_plan(changed,'b'*40,536,127)
        self.assertNotEqual(value['baseline'],policy.LEGACY_BASELINE)

    def test_complete_inventory_and_no_traversal(self):
        value={'schema':'biolens-full-dist-inventory/1','buildSourceCommit':'b'*40,'buildReceiptSha256':'d'*64,
               'files':{'index.html':{'sha256':'a'*64,'bytes':42},'assets/worker.wasm':{'sha256':'b'*64,'bytes':17}}}
        self.assertEqual(policy.validate_inventory(value,'b'*40,'d'*64),value)
        for name in ('../escape','C:/escape','assets/../escape','/escape','assets\\escape','./index.html'):
            with self.assertRaises(ValueError): policy.relative(name)
        changed=copy.deepcopy(value); changed['files']['index.html']['bytes']=True
        with self.assertRaises(ValueError): policy.validate_inventory(changed,'b'*40,'d'*64)

    def test_child_environment_clears_conflicts_and_preserves_parent(self):
        original={key:'1' for key in policy.TOUCHED};original['UNRELATED']='retained';before=dict(original)
        result=policy.environment(original,pathlib.Path('fixture'),pathlib.Path('python'),pathlib.Path('report'))
        self.assertEqual(original,before);self.assertEqual(result['UNRELATED'],'retained')
        self.assertEqual(result['BIOLENS_ACK_MODE'],'production-compact');self.assertNotIn('BIOLENS_E2E_ACK_MODE',result)
        enabled={name for name in policy.SWITCHES if result.get(name)=='1'}
        self.assertEqual(enabled,{'BIOLENS_PHASE_TRACE','BIOLENS_TIMELINE_TRACE','BIOLENS_PHASE_TIMELINE'})

    def manifests(self):
        specs=[]
        for i in range(536):
            specs.append({'id':str(i),'file':policy.CASE if i==0 else f'feature-{i%126}.spec.js',
                          'title':policy.TITLE if i==0 else f'case{i}','tests':[{'expectedStatus':'passed'}]})
        return {'errors':[],'suites':[{'specs':specs}]},{'errors':[],'specs':[copy.deepcopy(specs[0])]}
    def test_exact_manifest_ids_files_no_skip_or_drift(self):
        full,selected=self.manifests();plan=self.plan()
        self.assertEqual(policy.validate_manifests(full,selected,copy.deepcopy(full),plan),'0')
        for mutate in ('duplicate','skip','wrong_id','missing'):
            changed=copy.deepcopy(full)
            if mutate=='duplicate': changed['suites'][0]['specs'][1]['id']='0'
            elif mutate=='skip': changed['suites'][0]['specs'][1]['tests'][0]['expectedStatus']='skipped'
            elif mutate=='wrong_id': changed['suites'][0]['specs'][1]['id']='new'
            else: changed['suites'][0]['specs'].pop()
            with self.assertRaises(ValueError): policy.validate_manifests(changed,selected,full,plan)

    def observations(self):
        operations=[]
        for layout in ('Studio','Immersive'):
            for kind in ('key','click'):
                for i in range(10):
                    value=56 if not operations else 24
                    operations.append({'id':f'{layout}-{kind}-{i}','status':'observed','visibleVerified':True,
                                       'events':[{'trusted':True}],'entries':[{'duration':value}],'duration':value,
                                       'editTarget':{'strand':'+','start':0,'end':1,'sequence':'T'}})
        return {'scientific':0,'errors':[],'unexpected':[],'protocolFailures':[],
                'acknowledgmentProtocol':{'mode':'production-compact','postEventWorkspaceGets':0},
                'device':{'gpu':'Intel Iris Xe D3D11','viewport':[1440,1000],'dpr':1},
                'orientation':{'name':'forward','strand':'+'},'instrumented':True,'diagnosticCombination':{'mode':'phase-and-timeline'},
                'scope':{'bases':100000,'genes':400,'signals':2000,'profiles':5,'externalScientificSubmissions':0},
                'calibrationBefore':{'delivered':True},'calibrationAfter':{'delivered':True},'operations':operations}
    def test_all40_first_cold_retained_and_never_a_timing_acceptance_gate(self):
        value=self.observations();self.assertTrue(policy.validate_observations(value));self.assertEqual(value['operations'][0]['duration'],56)
        for mutate in ('missing','reorder','censor','untrusted'):
            changed=copy.deepcopy(value)
            if mutate=='missing': changed['operations'].pop(0)
            elif mutate=='reorder': changed['operations'][0],changed['operations'][1]=changed['operations'][1],changed['operations'][0]
            elif mutate=='censor': changed['operations'][0]['status']='censored-candidate'
            else: changed['operations'][0]['events'][0]['trusted']=False
            with self.assertRaises(ValueError): policy.validate_observations(changed)

    def test_unsupported_supervisor_has_no_fallback_or_output(self):
        supervisor=load('native-phase-windows-job')
        with patch.object(supervisor.os,'name','posix'):
            with self.assertRaisesRegex(RuntimeError,'no fallback'): supervisor.run_owned([],None,{},None,360)

    def test_new_build_cannot_silently_change_original_native_workload(self):
        def fake_git(*args):
            if args[0]=='rev-parse': return 'c'*40
            if args[:3]==('diff','--name-only',policy.LEGACY_BASELINE): return 'e2e/v4-event-timing.spec.js'
            return ''
        with patch.object(launcher,'git',side_effect=fake_git):
            with self.assertRaisesRegex(ValueError,'Original native'): launcher.verify_source('c'*40,'b'*40)

if __name__=='__main__': unittest.main()
