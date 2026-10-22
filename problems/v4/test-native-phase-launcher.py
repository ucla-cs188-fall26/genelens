"""Pure policy/guard fixtures. Never prepares, discovers or launches a process."""
import copy
import importlib.util
import pathlib
import unittest
from unittest.mock import patch
from types import SimpleNamespace

HERE=pathlib.Path(__file__).parent
def load(name):
    spec=importlib.util.spec_from_file_location('fixture_'+name.replace('-','_'),HERE/(name+'.py'))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module
policy=load('native-phase-plan');launcher=load('run-native-phase-frozen')

class Tests(unittest.TestCase):
    def recovery_inventory(self):
        return {'schema':'biolens-full-dist-inventory/1','buildSourceCommit':policy.RECOVERY_EMBEDDED_BUILD,'buildReceiptSha256':'d'*64,'files':copy.deepcopy(policy.RECOVERY_DIST_FILES),'embeddedWasmAsset':dict(policy.EMBEDDED_WASM)}

    def test_recovery_build_exact17_inventory_not_generic_embedded_admission(self):
        value=self.recovery_inventory()
        self.assertEqual(len(value['files']),17)
        self.assertIs(policy.validate_inventory(value,policy.RECOVERY_EMBEDDED_BUILD,'d'*64),value)
        for change in ('missing','extra','digest','size','runtime','declaration','external_bypass'):
            bad=copy.deepcopy(value)
            if change=='missing':bad['files'].pop('assets/TrainingPanel-AaluPAnv.js')
            elif change=='extra':bad['files']['assets/unreviewed.js']={'sha256':'a'*64,'bytes':1}
            elif change=='digest':bad['files']['assets/index-8KQkhcIP.js']['sha256']='a'*64
            elif change=='size':bad['files']['index.html']['bytes']+=1
            elif change=='runtime':bad['buildSourceCommit']='c'*40
            elif change=='declaration':bad['embeddedWasmAsset']['sha256']='b'*64
            else:
                bad.pop('embeddedWasmAsset');bad['files']['assets/fake.wasm']={'sha256':'a'*64,'bytes':1}
            with self.subTest(change=change),self.assertRaises(ValueError):policy.validate_inventory(bad,policy.RECOVERY_EMBEDDED_BUILD,'d'*64)
        with self.assertRaises(ValueError):policy.validate_inventory(value,'c'*40,'d'*64)

    def test_explicit_repository_and_independent_python_bind_selected_source_commands(self):
        repo=pathlib.Path('/fixture/recovery');python=pathlib.Path('/fixture/original/python.exe')
        calls=[]
        def run(command,**kwargs):calls.append(command);return SimpleNamespace(returncode=0,stdout=(str(repo)+'\n').encode(),stderr=b'')
        deps=pathlib.Path('/fixture/physical/node_modules')
        with patch.object(launcher,'REPO',pathlib.Path('/old')),patch.object(launcher,'PYTHON',pathlib.Path('/old/python.exe')),patch.object(launcher,'DEPENDENCY_ROOT',pathlib.Path('/old/deps')),patch.object(launcher,'safe'),patch.object(pathlib.Path,'resolve',lambda self,strict=False:self),patch.object(pathlib.Path,'is_dir',return_value=True),patch.object(pathlib.Path,'is_file',return_value=True),patch.object(launcher.subprocess,'run',side_effect=run):
            self.assertEqual(launcher.configure_runtime(repo,python,deps),(repo,python))
            launcher.git('rev-parse','HEAD')
            self.assertEqual(calls[0][1:3],['-C',str(repo)])
            self.assertEqual(calls[1][1:3],['-C',str(repo)])
            self.assertEqual(launcher.PYTHON,python)
            self.assertEqual(launcher.DEPENDENCY_ROOT,deps)
            receipt={'repository':str(repo),'pythonExecutable':str(python),'dependencyRoot':str(deps),'metadataPaths':launcher.metadata_identity()}
            launcher.validate_prepared_runtime(receipt)
            with self.assertRaisesRegex(ValueError,'dependency identity'):launcher.validate_prepared_runtime({**receipt,'dependencyRoot':'/different'})
            changed=copy.deepcopy(receipt);changed['metadataPaths']['rootPlan']='/different/plan.json'
            with self.assertRaisesRegex(ValueError,'metadata path'):launcher.validate_prepared_runtime(changed)

    def test_metadata_selection_is_existing_absolute_safe_and_failure_precedes_capture(self):
        paths={key:HERE/(key+'-new.json') for key in launcher.DEFAULT_METADATA_PATHS}
        originals=launcher.metadata_identity()
        with patch.object(launcher,'ROOT_PLAN',launcher.ROOT_PLAN),patch.object(launcher,'BUILD_INVENTORY',launcher.BUILD_INVENTORY),patch.object(launcher,'BUILD_RECEIPT',launcher.BUILD_RECEIPT),patch.object(launcher,'EXPECTED_DISCOVERY',launcher.EXPECTED_DISCOVERY),patch.object(launcher,'safe'),patch.object(pathlib.Path,'resolve',lambda self,strict=False:self),patch.object(pathlib.Path,'is_file',return_value=True):
            self.assertEqual(launcher.configure_metadata(paths),{key:str(value) for key,value in paths.items()})
        self.assertEqual(launcher.metadata_identity(),originals)
        for invalid in ('missing','relative','reparse'):
            selected=dict(paths)
            if invalid=='relative':selected['rootPlan']=pathlib.Path('relative.json')
            with self.subTest(invalid=invalid),patch.object(launcher.AUTHORITY,'PREPARE_PLAN_SHA256','a'*64),patch.object(launcher,'configure_runtime'),patch.object(launcher,'safe',side_effect=ValueError('Reparse forbidden') if invalid=='reparse' else None),patch.object(pathlib.Path,'resolve',lambda self,strict=False:self),patch.object(pathlib.Path,'is_file',return_value=invalid!='missing'),patch.object(launcher,'verify_root',side_effect=AssertionError('Capture/plan IO reached')):
                with self.assertRaises(ValueError):launcher.prepare(metadata_paths=selected)

    def test_unexpected_dependency_reparse_fails_before_git_or_capture(self):
        requested=pathlib.Path('/fixture/recovery/node_modules')
        def safe(path):
            if path==requested:raise ValueError('Reparse runtime/evidence path forbidden')
        with patch.object(launcher.AUTHORITY,'PREPARE_PLAN_SHA256','a'*64),patch.object(launcher,'safe',side_effect=safe),patch.object(launcher.subprocess,'run',side_effect=AssertionError('Git reached')),patch.object(launcher,'verify_root',side_effect=AssertionError('Capture reached')):
            with self.assertRaisesRegex(ValueError,'Reparse'):launcher.prepare('/fixture/recovery','/fixture/python.exe',requested)

    def test_owned_snapshot_junction_only_targets_independently_pinned_dependencies(self):
        deps=pathlib.Path('/fixture/physical/node_modules')
        with patch.object(launcher,'DEPENDENCY_ROOT',deps),patch.object(launcher,'safe'),patch.object(pathlib.Path,'is_junction',return_value=True),patch.object(pathlib.Path,'is_symlink',return_value=False),patch.object(pathlib.Path,'resolve',return_value=deps):
            launcher.validate_snapshot_dependencies(pathlib.Path('/fixture/snapshot'))
            with patch.object(pathlib.Path,'resolve',return_value=pathlib.Path('/unexpected')):
                with self.assertRaises(ValueError):launcher.validate_snapshot_dependencies(pathlib.Path('/fixture/snapshot'))
            with patch.object(pathlib.Path,'is_junction',return_value=False):
                with self.assertRaises(ValueError):launcher.validate_snapshot_dependencies(pathlib.Path('/fixture/snapshot'))

    def test_wrong_repository_or_python_fails_before_capture_or_plan_io(self):
        repo=pathlib.Path('/fixture/recovery');python=pathlib.Path('/fixture/original/python.exe')
        for invalid in ('nested','missing_python','not_exe','git_failure'):
            result=SimpleNamespace(returncode=1 if invalid=='git_failure' else 0,stdout=b'/fixture\n' if invalid=='nested' else (str(repo)+'\n').encode(),stderr=b'')
            with self.subTest(invalid=invalid),patch.object(launcher.AUTHORITY,'PREPARE_PLAN_SHA256','a'*64),patch.object(launcher,'safe'),patch.object(pathlib.Path,'resolve',lambda self,strict=False:self),patch.object(pathlib.Path,'is_dir',return_value=True),patch.object(pathlib.Path,'is_file',return_value=invalid!='missing_python'),patch.object(launcher.subprocess,'run',return_value=result),patch.object(launcher,'verify_root',side_effect=AssertionError('Plan/capture reached')):
                with self.assertRaises(ValueError):launcher.prepare(repo,python.with_suffix('.txt') if invalid=='not_exe' else python)

    def plan(self):
        return {'schema':'biolens-native-phase-root-plan/1','approvedFor':'one-native40-phase-timeline-diagnostic-not-acceptance',
                'commit':'c'*40,'baseline':'b'*40,'captureName':'v4-phasetimeline-EXAMPLE-ccccccc-v1',
                'buildInventorySha256':'a'*64,'buildReceiptSha256':'d'*64,'fullDiscoverySha256':'e'*64,
                'fullCaseCount':536,'fullFileCount':127,
                'nativeFixtureBlob':policy.LEGACY_NATIVE_FIXTURE_BLOB,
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
        for blob in (None,'0'*40,policy.CURRENT_NATIVE_FIXTURE_BLOB+'x'):
            with self.assertRaisesRegex(ValueError,'fixture blob'):policy.validate_plan({**value,'nativeFixtureBlob':blob},'b'*40,536,127)

    def test_complete_inventory_and_no_traversal(self):
        value={'schema':'biolens-full-dist-inventory/1','buildSourceCommit':'b'*40,'buildReceiptSha256':'d'*64,
               'files':{'index.html':{'sha256':'a'*64,'bytes':42},'assets/worker.wasm':{'sha256':'b'*64,'bytes':17}}}
        self.assertEqual(policy.validate_inventory(value,'b'*40,'d'*64),value)
        for name in ('../escape','C:/escape','assets/../escape','/escape','assets\\escape','./index.html'):
            with self.assertRaises(ValueError): policy.relative(name)
        changed=copy.deepcopy(value); changed['files']['index.html']['bytes']=True
        with self.assertRaises(ValueError): policy.validate_inventory(changed,'b'*40,'d'*64)

    def test_current_embedded_wasm_inventory_requires_exact17_paths_asset_bytes_hash_and_build(self):
        files={name:{'sha256':'a'*64,'bytes':42} for name in policy.EMBEDDED_DIST_PATHS}
        files[policy.EMBEDDED_WASM['path']]={key:policy.EMBEDDED_WASM[key] for key in ('sha256','bytes')}
        value={'schema':'biolens-full-dist-inventory/1','buildSourceCommit':policy.EMBEDDED_BUILD,'buildReceiptSha256':'d'*64,'files':files,'embeddedWasmAsset':dict(policy.EMBEDDED_WASM)}
        self.assertEqual(len(files),17);self.assertFalse(any(name.endswith('.wasm') for name in files));self.assertIs(policy.validate_inventory(value,policy.EMBEDDED_BUILD,'d'*64),value)
        for change in ('missing','extra','rename','asset_hash','asset_size','declaration_hash','declaration_size','declaration_path','html','source','receipt'):
            bad=copy.deepcopy(value)
            if change=='missing':bad['files'].pop('third-party/hash-wasm.txt')
            elif change=='extra':bad['files']['assets/extra.js']={'sha256':'a'*64,'bytes':1}
            elif change=='rename':bad['files']['assets/renamed.js']=bad['files'].pop('assets/ResearchPanel-D4CgAKGO.js')
            elif change=='asset_hash':bad['files'][policy.EMBEDDED_WASM['path']]['sha256']='b'*64
            elif change=='asset_size':bad['files'][policy.EMBEDDED_WASM['path']]['bytes']+=1
            elif change=='declaration_hash':bad['embeddedWasmAsset']['sha256']='b'*64
            elif change=='declaration_size':bad['embeddedWasmAsset']['bytes']+=1
            elif change=='declaration_path':bad['embeddedWasmAsset']['path']='assets/other.js'
            elif change=='html':bad['files'].pop('index.html')
            elif change=='source':bad['buildSourceCommit']='b'*40
            else:bad['buildReceiptSha256']='e'*64
            with self.subTest(change=change),self.assertRaises(ValueError):policy.validate_inventory(bad,policy.EMBEDDED_BUILD,'d'*64)

    def test_only_reviewed_guest_false_fixture_blob_delta_has_explicit_authority(self):
        old,new=policy.LEGACY_NATIVE_FIXTURE_BLOB,policy.CURRENT_NATIVE_FIXTURE_BLOB
        self.assertTrue(policy.validate_measurement_change([],old,old,old))
        self.assertTrue(policy.validate_measurement_change([policy.NATIVE_FIXTURE_PATH],old,new,new))
        for changed,legacy,current,approved in (([policy.NATIVE_FIXTURE_PATH],old,new,None),([policy.NATIVE_FIXTURE_PATH],old,new,old),([],old,new,new),([policy.NATIVE_FIXTURE_PATH,'shared/phase-diagnostic.js'],old,new,new),(['e2e/helpers/input-phase-capture.js'],old,new,new),([policy.NATIVE_FIXTURE_PATH],old,'c'*40,new),([policy.NATIVE_FIXTURE_PATH],'c'*40,new,new),([policy.NATIVE_FIXTURE_PATH,policy.NATIVE_FIXTURE_PATH],old,new,new)):
            with self.assertRaisesRegex(ValueError,'Original native'):policy.validate_measurement_change(changed,legacy,current,approved)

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

    def test_launcher_admits_only_explicit_reviewed_blob_while_retaining_other_measurement_source_guards(self):
        changes=[policy.NATIVE_FIXTURE_PATH]
        def fake_git(*args):
            if args==('rev-parse','c'*40):return 'c'*40
            if args==('rev-parse',policy.LEGACY_BASELINE+':'+policy.NATIVE_FIXTURE_PATH):return policy.LEGACY_NATIVE_FIXTURE_BLOB
            if args==('rev-parse','c'*40+':'+policy.NATIVE_FIXTURE_PATH):return policy.CURRENT_NATIVE_FIXTURE_BLOB
            if args[:3]==('diff','--name-only',policy.LEGACY_BASELINE):return '\n'.join(changes)
            if args[0]=='ls-tree':return '100644 blob '+'f'*40+'\tsrc/App.jsx\0'
            if args[0]=='rev-parse':return 'f'*40
            return ''
        with patch.object(launcher,'git',side_effect=fake_git):
            self.assertEqual(launcher.verify_source('c'*40,'b'*40,native_fixture_blob=policy.CURRENT_NATIVE_FIXTURE_BLOB),{})
            changes.append('e2e/helpers/timeline-capture.js')
            with self.assertRaisesRegex(ValueError,'Original native'):launcher.verify_source('c'*40,'b'*40,native_fixture_blob=policy.CURRENT_NATIVE_FIXTURE_BLOB)

if __name__=='__main__': unittest.main()
