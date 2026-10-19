import importlib.util
import copy
import hashlib
import json
import tempfile
import pathlib
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('closure',pathlib.Path(__file__).with_name('verify-q1-qc-closure.py'))
closure=importlib.util.module_from_spec(spec); spec.loader.exec_module(closure)

class ClosureTests(unittest.TestCase):
    def samples(self): return {name:{'called':22000,'hets':400} for name in ('A','B','C')}
    def rows(self):
        return [dict(a=a,b=b,common=21500,hetA=400,hetB=400,coefficient=.1 if (a,b)==('B','C') else 0)
                for a,b in [('A','B'),('A','C'),('B','C')]]
    def test_independent_closure_preserves_excluded_relative_bridge(self):
        result=closure.reconstruct(self.samples(),self.rows(),[('A','B')],['A'])
        self.assertEqual(result['allSourceComponents'],[['A','B','C']])
        self.assertEqual(result['retained'],[]); self.assertEqual(result['processedPairs'],3)
    def test_unknown_and_deterministic_resolution(self):
        rows=self.rows(); rows[0]['hetA']=0; rows[0]['coefficient']=None
        result=closure.reconstruct(self.samples(),rows,[],[])
        self.assertEqual(result['retained'],['A','C']); self.assertEqual(result['unknownPairs'],1)
    def test_partial_duplicate_and_impossible_counts_reject(self):
        for rows in (self.rows()[:-1],self.rows()+[self.rows()[0]],self.rows()[::-1],self.rows()+[None]):
            with self.assertRaises(ValueError): closure.reconstruct(self.samples(),rows,[],[])
        rows=self.rows(); rows[0]['common']=True
        with self.assertRaises(ValueError): closure.reconstruct(self.samples(),rows,[],[])
    def test_literal_identity_and_row_shape(self):
        rows=self.rows(); rows[0]['extra']=False
        with self.assertRaises(ValueError): closure.reconstruct(self.samples(),rows,[],[])
        samples=self.samples(); samples['']=samples.pop('A')
        with self.assertRaises(ValueError): closure.reconstruct(samples,self.rows(),[],[])
        with self.assertRaises(ValueError): closure.reconstruct(self.samples(),self.rows(),[],[False])
    def test_tie_break_retains_more_calls_then_hets_then_smallest_id(self):
        for changed,winner in (({'called':21999},'A'),({'hets':399},'A'),({'hets':401},'B')):
            samples={name:{'called':22000,'hets':400} for name in ('A','B')}
            samples['B'].update(changed)
            row=dict(a='A',b='B',common=21500,hetA=0,hetB=0,coefficient=None)
            self.assertEqual(closure.reconstruct(samples,[row],[],[])['retained'],[winner])
    def test_unapproved_future_runner_denies_before_any_data_io(self):
        spec=importlib.util.spec_from_file_location('proof_runner',pathlib.Path(__file__).with_name('run-independent-qc-proof.py'))
        runner=importlib.util.module_from_spec(spec); spec.loader.exec_module(runner)
        with patch.object(runner.AUTHORITY,'QC_PROOF_PLAN_SHA256',None), patch.object(runner,'sha',side_effect=AssertionError('data accessed')):
            with self.assertRaises(ValueError): runner.verify_authority()
    def test_pure_original_receipt_lineage_and_literal_flags(self):
        spec=importlib.util.spec_from_file_location('proof_runner_lineage',pathlib.Path(__file__).with_name('run-independent-qc-proof.py'))
        runner=importlib.util.module_from_spec(spec); spec.loader.exec_module(runner)
        ids=sorted(['1KG:S'+str(i) for i in range(2504)]+['SGDP:S'+str(i) for i in range(278)])
        pins={key:str(i+1)*64 for i,key in enumerate(('report','binary','matrix','matrixReceipt','qcRootPlan','matrixVerification'))}
        plan={'fileSha256':pins}
        receipt={'schema':'biolens-q1-matrix-only/1','complete':True,'sourceQualifiedIds':ids,
                 'identitySha256':hashlib.sha256(json.dumps(ids,separators=(',',':')).encode()).hexdigest(),
                 'matrixSha256':pins['matrix'],'rootAcceptanceSha256':'a'*64}
        report={'schema':'biolens-q1-combined-source-qc/1','complete':True,'processedPairs':3868371,'expectedPairs':3868371,
                'sampleCount':2782,'markerCount':23770,'unknownPairs':17,'matrixSha256':pins['matrix'],
                'matrixReceiptSha256':pins['matrixReceipt'],'rootPlanSha256':pins['qcRootPlan'],
                **{key:False for key in ('fitApproved','partitioned','frequenciesFitted','calibrationEvaluated','finalTestEvaluated')}}
        acceptance={'schema':'biolens-q1-qc-stage-acceptance/1','complete':True,'fitApproved':False,
                    'qcReportSha256':pins['report'],'binarySha256':pins['binary'],'rootPlanSha256':pins['qcRootPlan'],
                    'elapsedSecondsThroughFinalValidation':12.5}
        root={'schema':'biolens-q1-qc-root-plan/1','approvedFor':'combined-source-qc-only-not-fit',
              'matrixSha256':pins['matrix'],'matrixReceiptSha256':pins['matrixReceipt'],
              'matrixVerificationReceiptSha256':pins['matrixVerification'],'sourceAcceptanceSha256':'a'*64}
        original=[report,acceptance,receipt,root,plan]
        self.assertEqual(runner.validate_receipts(*original),ids)
        for index,key,value in ((0,'unknownPairs',False),(0,'fitApproved',0),(1,'fitApproved',True),
                                (1,'elapsedSecondsThroughFinalValidation',True),(1,'elapsedSecondsThroughFinalValidation',float('nan')),
                                (1,'elapsedSecondsThroughFinalValidation',300.01),(2,'identitySha256','0'*64),
                                (3,'matrixVerificationReceiptSha256','0'*64),(3,'sourceAcceptanceSha256','0'*64)):
            altered=copy.deepcopy(original); altered[index][key]=value
            with self.assertRaises(ValueError,msg=key): runner.validate_receipts(*altered)
    def test_late_rejection_marker_or_foreign_directory_invalidates_tree(self):
        spec=importlib.util.spec_from_file_location('proof_runner_tree',pathlib.Path(__file__).with_name('run-independent-qc-proof.py'))
        runner=importlib.util.module_from_spec(spec); spec.loader.exec_module(runner)
        with tempfile.TemporaryDirectory() as location:
            directory=pathlib.Path(location)
            for name in ('pairs.bin','complete.json','qc-report.json','qc-acceptance.json'):
                (directory/name).touch()
            runner.verify_qc_tree(directory)
            marker=directory/'external-deadline.json'; marker.touch()
            with self.assertRaises(ValueError): runner.verify_qc_tree(directory)
            marker.unlink()
            (directory/'unexpected').mkdir()
            with self.assertRaises(ValueError): runner.verify_qc_tree(directory)

if __name__=='__main__': unittest.main()
