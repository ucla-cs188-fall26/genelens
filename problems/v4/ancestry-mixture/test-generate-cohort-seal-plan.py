"""Prospective synthetic metadata fixtures; no actual archive access or seal."""
import copy
import importlib.util
import io
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('seal_plan',pathlib.Path(__file__).with_name('generate-cohort-seal-plan.py'))
plan=importlib.util.module_from_spec(spec); spec.loader.exec_module(plan)

class Tests(unittest.TestCase):
    def test_unset_proof_pin_rejects_before_io_spawn_or_loader(self):
        with patch.object(plan,'INDEPENDENT_PROOF_SHA256',None),patch.object(plan,'safe',side_effect=AssertionError('Filesystem reached')),patch.object(plan,'load_runner',side_effect=AssertionError('Loader reached')),patch.object(plan.subprocess,'run',side_effect=AssertionError('Child reached')):
            with self.assertRaisesRegex(ValueError,'not pinned'): plan.worker()
            with self.assertRaisesRegex(ValueError,'not pinned'): plan.main(['--author-metadata-only'])
        self.assertNotIn('numpy',plan.__dict__)

    def test_exact_metadata_only_contract(self):
        runner=plan.load_runner()
        original_anchor=runner.AUTHORITY.COHORT_PLAN_SHA256
        self.assertEqual(set(plan.PRODUCER_SHA256),set(runner.PRODUCERS))
        with patch.object(plan,'INDEPENDENT_PROOF_SHA256','a'*64):
            files={**plan.FILE_SHA256,'binaryVerification':'a'*64}
            document=plan.plan_document(files,dict(plan.PRODUCER_SHA256))
            self.assertEqual(set(files),set(runner.FILES))
            self.assertEqual(document['approvedFor'],'metadata-cohort-seal-only-not-fit')
            self.assertNotIn('cohort-seal-root-authority.py',document['producerSha256'])
            with self.assertRaises(ValueError): plan.plan_document({**files,'binaryVerification':'b'*64},plan.PRODUCER_SHA256)
        self.assertEqual(runner.AUTHORITY.COHORT_PLAN_SHA256,original_anchor)

    def test_snapshot_budget_growth_and_exclusive_publish(self):
        with tempfile.TemporaryDirectory() as location:
            root=pathlib.Path(location); path=root/'fixture'; path.write_bytes(b'abc')
            digest=plan.hashlib.sha256(b'abc').hexdigest()
            with patch.object(pathlib.Path,'open',side_effect=AssertionError('Unreserved IO')):
                with self.assertRaises(ValueError): plan.ReadBudget(3).read(path,digest)
            with patch.object(pathlib.Path,'open',return_value=io.BytesIO(b'abcd')):
                with self.assertRaises(ValueError): plan.ReadBudget().read(path,digest)
            budget=plan.ReadBudget(4); self.assertEqual(budget.read(path,digest),b'abc'); self.assertEqual(budget.charged,4)
            output=root/'plan.json'; plan.publish(output,{'fitApproved':False})
            with self.assertRaises(FileExistsError): plan.publish(output,{'fitApproved':True})

    def fixture(self):
        ids=sorted([f'1KG:S{i:04}' for i in range(2504)]+[f'SGDP:S{i:04}' for i in range(278)])
        components=[[n] for n in ids]; footer={'sha256':'b'*64}
        qc={'schema':'biolens-q1-combined-source-qc/1','complete':True,'processedPairs':3868371,'expectedPairs':3868371,
            'sampleCount':2782,'markerCount':23770,'unknownPairs':5845,'durableReceipt':footer,'rootPlanSha256':'c'*64,
            'allSourceComponents':components,'retained':ids,**{k:False for k in ('fitApproved','partitioned','frequenciesFitted','calibrationEvaluated','finalTestEvaluated')}}
        acceptance={'schema':'biolens-q1-qc-stage-acceptance/1','complete':True,'fitApproved':False,
                    'qcReportSha256':plan.FILE_SHA256['qcReport'],'binarySha256':'b'*64,'rootPlanSha256':'c'*64}
        proof={'schema':'biolens-q1-qc-independent-verification/1','binaryVerificationPassed':True,'fitApproved':False,
               'qcReportSha256':plan.FILE_SHA256['qcReport'],'qcAcceptanceSha256':plan.FILE_SHA256['qcAcceptance'],
               'proofRootPlanSha256':plan.PROOF_ROOT_PLAN_SHA256,'processedPairs':3868371,'sampleCount':2782,'markerCount':23770,
               'elapsedSeconds':4.0,'durableReceipt':footer,'binarySha256':'b'*64,'rootPlanSha256':'c'*64,
               'matrixSha256':'d'*64,'sourceAcceptanceSha256':'e'*64,
               'allSourceComponentsSha256':plan.hashlib.sha256(plan.json.dumps(components,sort_keys=True,separators=(',',':')).encode()).hexdigest()}
        matrix={'schema':'biolens-q1-matrix-only/1','complete':True,'sourceQualifiedIds':ids,'matrixSha256':'d'*64,'rootAcceptanceSha256':'e'*64}
        protocol={'schema':'biolens-approved-native-source-protocol/1','approval':'source-qc-only-not-fit','config':{'minimumGroups':{'train':10,'cal':3,'test':3}}}
        return [qc,acceptance,proof,matrix,protocol]

    def test_literal_full_scope_and_original_proof_lineage(self):
        fixture=self.fixture(); self.assertTrue(plan.validate_metadata(*fixture))
        for index,key,value in ((0,'unknownPairs',False),(0,'fitApproved',0),(2,'elapsedSeconds',float('nan')),
                                (2,'processedPairs',True),(2,'proofRootPlanSha256','f'*64),(2,'allSourceComponentsSha256','0'*64)):
            changed=copy.deepcopy(fixture); changed[index][key]=value
            with self.assertRaises(ValueError,msg=key): plan.validate_metadata(*changed)

    def test_no_dropped_background_bridge_or_repartition(self):
        fixture=self.fixture(); fixture[0]['allSourceComponents'][0].append(fixture[0]['allSourceComponents'][1][0])
        with self.assertRaises(ValueError): plan.validate_metadata(*fixture)
        fixture=self.fixture(); fixture[4]['config']['minimumGroups']['test']=2
        with self.assertRaises(ValueError): plan.validate_metadata(*fixture)

if __name__=='__main__': unittest.main()
