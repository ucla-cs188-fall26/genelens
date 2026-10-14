import importlib.util
import pathlib
import unittest
import tempfile
import subprocess
import ast
import hashlib
from unittest.mock import patch
from types import SimpleNamespace

HERE=pathlib.Path(__file__).parent
def load(file):
    spec=importlib.util.spec_from_file_location(file,HERE/(file+'.py'))
    module=importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module
helper=load('cohort-seal-only'); runner=load('run-cohort-seal-only')


class SealTests(unittest.TestCase):
    def fixture(self):
        samples={}
        for group in helper.GROUPS:
            for index in range(30):
                source='SGDP' if group==helper.GROUPS[-1] else '1KG'
                name=f'{source}:{group}:{index:03}'
                samples[name]={'source':source,'group':group,'population':group,'region':'America' if source=='SGDP' else 'not-applicable'}
        return samples
    def test_missing_authority_rejects_before_metadata_access(self):
        with patch.object(runner,'bounded',side_effect=AssertionError('metadata accessed')):
            with self.assertRaises(ValueError): runner.verify_plan()
    def test_whole_background_bridge_and_determinism(self):
        samples=self.fixture(); ids=sorted(samples)
        samples['SGDP:background']={'source':'SGDP','group':'not-pure','population':'Background','region':'Other'}
        components=[[ids[0],'SGDP:background',ids[1]]]+[[name] for name in ids[2:]]
        first=helper.seal(samples,components,ids,helper.protocol.PROPOSED)
        second=helper.seal(samples,components[::-1],ids[::-1],helper.protocol.PROPOSED)
        self.assertEqual(first,second)
        chosen=sum(first['representatives'].values(),[])
        self.assertIn(ids[0],chosen); self.assertNotIn(ids[1],chosen)
        self.assertIn(sorted(components[0]),first['allSourceComponents'])
        self.assertFalse(first['genotypesRead'])
    def test_insufficient_components_no_repartition(self):
        samples=self.fixture()
        with self.assertRaises(ValueError): helper.seal(samples,[list(samples)],list(samples),helper.protocol.PROPOSED)
    def test_component_census_cannot_drop_or_duplicate_background(self):
        samples=self.fixture(); ids=sorted(samples)
        for components in ([[name] for name in ids[:-1]],[[name] for name in ids]+[[ids[0]]]):
            with self.assertRaises(ValueError): helper.seal(samples,components,ids,helper.protocol.PROPOSED)
    def test_panel_uses_same_exact_cohort_algorithm(self):
        panel=load('native-panel-candidate')
        samples=self.fixture(); ids=sorted(samples); components=[[name] for name in ids]
        self.assertEqual(helper.seal(samples,components,ids,helper.protocol.PROPOSED),panel.partitions(samples,components,ids,helper.protocol.PROPOSED))
    def test_frozen_pre_refactor_algorithm_exact_output_parity(self):
        # Frozen repository source before pure-helper refactor; compile ONLY
        # basis/partitions, never import its NumPy/scientific dependencies.
        raw=subprocess.check_output(['git','show','8116920:problems/v4/ancestry-mixture/native-panel-candidate.py'],cwd=HERE.parents[2])
        tree=ast.parse(raw)
        functions=[node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name in ('basis','partitions')]
        self.assertEqual(len(functions),2)
        namespace={'protocol':helper.protocol,'GROUPS':helper.GROUPS,'hashlib':hashlib}
        exec(compile(ast.Module(body=functions,type_ignores=[]),'frozen-8116920-cohort','exec'),namespace)
        samples=self.fixture(); ids=sorted(samples)
        samples['SGDP:background']={'source':'SGDP','group':'not-pure','population':'Other','region':'Other'}
        components=[[ids[0],'SGDP:background',ids[1]]]+[[name] for name in ids[2:]]
        legacy=namespace['partitions'](samples,components,ids,helper.protocol.PROPOSED)
        current=helper.seal(samples,components,ids,helper.protocol.PROPOSED)
        self.assertEqual({key:current[key] for key in legacy},legacy)
    def test_failure_does_not_mutate_unowned_directory(self):
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory)
            with patch.object(runner,'DEST',root),patch.object(runner,'OUTPUT_OWNED',False):
                runner.reject('seal-rejected.json','fixture')
                self.assertFalse((root/'seal-rejected.json').exists())
            with patch.object(runner,'DEST',root),patch.object(runner,'OUTPUT_OWNED',True):
                runner.reject('seal-rejected.json','fixture')
                self.assertIs(runner.json.loads((root/'seal-rejected.json').read_bytes())['complete'],False)
    def test_unapproved_launch_cannot_spawn(self):
        with patch.object(runner.subprocess,'Popen',side_effect=AssertionError('child spawned')):
            with self.assertRaises(ValueError): runner.launch()
    def test_deadline_cannot_mark_raced_foreign_nonce_stage(self):
        with tempfile.TemporaryDirectory() as directory:
            dest=pathlib.Path(directory)/'raced'; calls=[0]
            def wait(timeout=None):
                calls[0]+=1
                if calls[0]==1:
                    dest.mkdir()
                    (dest/'stage-start.json').write_text(runner.json.dumps({'stage':'cohort-seal-only',
                        'rootPlanSha256':'c'*64,'childPid':123,'runNonce':'b'*32}))
                    raise subprocess.TimeoutExpired('fixture',300)
                return 0
            child=SimpleNamespace(pid=123,wait=wait,kill=lambda:None)
            with patch.object(runner,'DEST',dest),patch.object(runner,'OUTPUT_OWNED',False),\
                 patch.object(runner.AUTHORITY,'COHORT_PLAN_SHA256','c'*64),\
                 patch.object(runner.secrets,'token_hex',return_value='a'*32),\
                 patch.object(runner.subprocess,'Popen',return_value=child):
                with self.assertRaises(subprocess.TimeoutExpired): runner.launch()
            self.assertFalse((dest/'external-deadline.json').exists())

if __name__=='__main__': unittest.main()
