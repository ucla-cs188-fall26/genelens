"""Pure failed-seal metadata fixtures; no actual archive/data access."""
import importlib.util
import io
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('shortage',pathlib.Path(__file__).with_name('diagnose-cohort-shortage.py'))
diagnostic=importlib.util.module_from_spec(spec); spec.loader.exec_module(diagnostic)
cohort=diagnostic.load_cohort()

class Tests(unittest.TestCase):
    def fixture(self,native_count=30):
        samples={}
        for group in cohort.GROUPS:
            for i in range(native_count if group==cohort.GROUPS[-1] else 30):
                source='SGDP' if group==cohort.GROUPS[-1] else '1KG'
                samples[f'{source}:{group}:{i:03}']={'source':source,'population':group,'group':group,'region':'America' if source=='SGDP' else 'Other'}
        ids=sorted(samples)
        return samples,[[n] for n in ids],ids

    def test_original_assignment_exact_parity_not_repartition(self):
        samples,components,retained=self.fixture()
        original=cohort.seal(samples,components,retained,cohort.protocol.PROPOSED)
        result=diagnostic.diagnose(samples,components,retained,[],cohort.protocol.PROPOSED,cohort)
        self.assertEqual(result['counts'],original['counts'])
        self.assertEqual(result['originalAssignmentForDiagnosisOnly']['representatives'],original['representatives'])
        self.assertEqual(result['originalAssignmentForDiagnosisOnly']['fullComponents'],original['fullComponents'])
        self.assertEqual(result['shortages'],[])
        self.assertIs(result['acceptedSeal'],False)

    def test_failed_minimum_reported_without_adjusting_original_allocation(self):
        samples,components,retained=self.fixture(2)
        with self.assertRaisesRegex(ValueError,'Insufficient'): cohort.seal(samples,components,retained,cohort.protocol.PROPOSED)
        result=diagnostic.diagnose(samples,components,retained,[],cohort.protocol.PROPOSED,cohort)
        self.assertEqual(sum(result['counts'][k][cohort.GROUPS[-1]] for k in ('train','cal','test')),2)
        self.assertEqual({r['basis'] for r in result['shortages']},{cohort.GROUPS[-1]})
        self.assertEqual(result['minimumGroups'],{'train':10,'cal':3,'test':3})
        self.assertFalse(result['assignmentChanged']); self.assertFalse(result['acceptedSeal'])

    def test_excluded_background_bridge_and_original_exclusion_reasons_preserved(self):
        samples,components,retained=self.fixture(3)
        native=sorted(n for n in samples if n.startswith('SGDP:'))
        samples['SGDP:background']={'source':'SGDP','population':'Other','group':'Other','region':'Other'}
        components=[g for g in components if not set(g)&set(native[:2])]+[[native[0],'SGDP:background',native[1]]]
        retained.remove(native[0])
        reasons=[{'sample':native[0],'reason':'fixed-panel-sample-coverage'}]
        result=diagnostic.diagnose(samples,components,retained,reasons,cohort.protocol.PROPOSED,cohort)
        group=next(g for g in result['nativeBearingComponents'] if native[0] in g['allMembers'])
        self.assertIn('SGDP:background',group['allMembers'])
        self.assertEqual(group['selectedRepresentative'],native[1])
        self.assertEqual(next(r for r in result['nativeIndividuals'] if r['sample']==native[0])['exclusions'],reasons)
        self.assertEqual(result['availableByBasis'][cohort.GROUPS[-1]]['originalIndividuals'],3)
        self.assertEqual(result['availableByBasis'][cohort.GROUPS[-1]]['retainedIndividuals'],2)

    def test_unapproved_denies_before_io_loader_and_spawn(self):
        with patch.object(diagnostic,'DIAGNOSTIC_APPROVAL',None),patch.object(diagnostic,'safe',side_effect=AssertionError('IO reached')),patch.object(diagnostic,'load_cohort',side_effect=AssertionError('Loader reached')),patch.object(diagnostic.subprocess,'run',side_effect=AssertionError('Spawn reached')):
            with self.assertRaises(ValueError): diagnostic.worker()
            with self.assertRaises(ValueError): diagnostic.main(['--diagnose-only'])
        self.assertNotIn('numpy',diagnostic.__dict__)

    def test_bounded_snapshot_exclusive_output_and_child_scoped_resources(self):
        with tempfile.TemporaryDirectory() as location:
            root=pathlib.Path(location); path=root/'fixture'; path.write_bytes(b'abc')
            digest=diagnostic.hashlib.sha256(b'abc').hexdigest()
            with patch.object(pathlib.Path,'open',side_effect=AssertionError('Unreserved IO')):
                with self.assertRaises(ValueError): diagnostic.ReadBudget(3).read(path,digest)
            with patch.object(pathlib.Path,'open',return_value=io.BytesIO(b'abcd')):
                with self.assertRaises(ValueError): diagnostic.ReadBudget().read(path,digest)
            self.assertEqual(diagnostic.ReadBudget(4).read(path,digest),b'abc')
            out=root/'out.json'; diagnostic.publish(out,{'acceptedSeal':False})
            with self.assertRaises(FileExistsError): diagnostic.publish(out,{'acceptedSeal':True})
            before=dict(diagnostic.os.environ)
            def child(command,env,timeout):
                self.assertEqual(timeout,30)
                self.assertEqual(command[-2:],['--child','--diagnose-only'])
                self.assertTrue(all(env[n]=='1' for n in diagnostic.THREADS))
                return type('Result',(),{'returncode':0})()
            with patch.object(diagnostic,'DIAGNOSTIC_APPROVAL','failed-seal-metadata-diagnostic-only'),patch.object(diagnostic,'OUTPUT',root/'new.json'),patch.object(diagnostic,'REJECTION',root/'rejected.json'),patch.object(diagnostic.subprocess,'run',side_effect=child):
                self.assertEqual(diagnostic.main(['--diagnose-only']),0)
            self.assertEqual(dict(diagnostic.os.environ),before)

if __name__=='__main__': unittest.main()
