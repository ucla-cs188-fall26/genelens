"""Pure metadata fixtures: no real source files, matrix, QC or NumPy."""
import importlib.util
import pathlib
import tempfile
import unittest
import json
import io
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('qc_plan',pathlib.Path(__file__).with_name('generate-q1-qc-plan.py'))
plan=importlib.util.module_from_spec(spec); spec.loader.exec_module(plan)


class Tests(unittest.TestCase):
 def test_exact_nine_sources_anchor_excluded_and_no_fit_authority(self):
  runner=plan.load('run-q1-qc-only')
  hashes=dict(plan.PRODUCER_SHA256)
  document=plan.plan_document(hashes)
  self.assertEqual(len(document['producerSourceSha256']),9)
  self.assertNotIn('q1-qc-root-authority.py',document['producerSourceSha256'])
  self.assertEqual(document['approvedFor'],'combined-source-qc-only-not-fit')
  self.assertEqual(document['matrixSha256'],plan.PINS['matrixSha256'])
  with self.assertRaises(ValueError): plan.plan_document({**hashes,'unexpected.py':'b'*64})
  hashes[next(iter(hashes))]='G'*64
  with self.assertRaises(ValueError): plan.plan_document(hashes)

 def test_reads_budget_hash_size_and_exclusive_output(self):
  with tempfile.TemporaryDirectory() as directory:
   path=pathlib.Path(directory)/'fixture'; path.write_bytes(b'abc')
   budget=plan.ReadBudget(5)
   self.assertEqual(budget.read(path,3,plan.hashlib.sha256(b'abc').hexdigest()),b'abc')
   with self.assertRaises(ValueError): budget.read(path,3)
   with self.assertRaises(ValueError): plan.ReadBudget().read(path,2)
   with self.assertRaises(ValueError): plan.ReadBudget().file_hash(path,'0'*64)
   output=pathlib.Path(directory)/'output.json'
   digest=plan.publish(output,{'fitApproved':False})
   self.assertEqual(digest,plan.hashlib.sha256(output.read_bytes()).hexdigest())
   with self.assertRaises(FileExistsError): plan.publish(output,{'fitApproved':True})

 def test_import_and_metadata_plan_do_not_load_numpy_or_scientific_stage(self):
  self.assertNotIn('numpy',plan.__dict__)
  self.assertEqual(plan.MAX_READ,100*1024*1024)
  self.assertEqual(plan.SECONDS,300)
  self.assertEqual(len(plan.THREADS),6)

 def test_budget_reserved_before_open_and_growth_rejected(self):
  with tempfile.TemporaryDirectory() as directory:
   path=pathlib.Path(directory)/'fixture'; path.write_bytes(b'abc')
   for operation in ('read','hash'):
    budget=plan.ReadBudget(3)
    with patch.object(pathlib.Path,'open',side_effect=AssertionError('Must reserve before opening')):
     with self.assertRaisesRegex(ValueError,'read budget'):
      if operation=='read': budget.read(path,10)
      else: budget.file_hash(path,plan.hashlib.sha256(b'abc').hexdigest(),3)
   with patch.object(pathlib.Path,'open',return_value=io.BytesIO(b'abcd')):
    with self.assertRaisesRegex(ValueError,'snapshot size'): plan.ReadBudget().read(path,10)
   with patch.object(pathlib.Path,'open',return_value=io.BytesIO(b'abcd')):
    with self.assertRaisesRegex(ValueError,'Extra physical'): plan.ReadBudget().file_hash(path,plan.hashlib.sha256(b'abc').hexdigest(),3)
   with patch.object(pathlib.Path,'open',return_value=io.BytesIO(b'ab')):
    with self.assertRaisesRegex(ValueError,'Truncated'): plan.ReadBudget().file_hash(path,plan.hashlib.sha256(b'abc').hexdigest(),3)
   budget=plan.ReadBudget(4)
   self.assertEqual(budget.file_hash(path,plan.hashlib.sha256(b'abc').hexdigest(),3),3)
   self.assertEqual(budget.bytes,4)

 def test_prospective_protocol_and_full_matrix_metadata_positive_and_rejections(self):
  runner=plan.load('run-q1-qc-only'); protocol_module=plan.load('protocol-qc')
  protocol={'schema':'biolens-approved-native-source-protocol/1','approval':'source-qc-only-not-fit','config':protocol_module.PROPOSED}
  ids=sorted([f'1KG:FIXTURE{i:04d}' for i in range(2504)]+[f'SGDP:FIXTURE{i:04d}' for i in range(278)])
  flags={key:False for key in ('qcStarted','fitApproved','calibrationEvaluated','finalTestEvaluated')}
  receipt={'schema':'biolens-q1-matrix-only/1','complete':True,'shape':[2782,23770],'dtype':'uint8','matrixBytes':66128268,'identitySha256':plan.hashlib.sha256(json.dumps(ids,separators=(',',':')).encode()).hexdigest(),'dosageCounts':{'0':66128140,'1':0,'2':0,'3':0},'sourceQualifiedIds':ids,'sourceFileSha256':{'fixture':'a'*64},**flags}
  receipt.update(matrixSha256=plan.PINS['matrixSha256'],rootAcceptanceSha256=plan.PINS['sourceAcceptanceSha256'])
  proof={'schema':'biolens-q1-matrix-verification/1','matrixVerificationPassed':True,**{key:plan.PINS[key] for key in ('matrixReceiptSha256','matrixSha256','sourceAcceptanceSha256')},'identitySha256':receipt['identitySha256'],'shape':[2782,23770],'cells':66128140,'dosageCounts':receipt['dosageCounts'],**flags}
  intake={'schema':'biolens-q1-root-acceptance/1','approvedFor':'caller-only-source-qc-not-fit','counts':{'markers':23770,'referenceSamples':2504,'publicSamples':278},'fileSha256':receipt['sourceFileSha256'],'protocolIdentitySha256':plan.hashlib.sha256(json.dumps(protocol,sort_keys=True,separators=(',',':')).encode()).hexdigest()}
  self.assertEqual(plan.validate_inputs(receipt,proof,intake,protocol,runner),ids)
  for broken in ({**proof,'fitApproved':0},{**proof,'cells':True},{**proof,'matrixVerificationPassed':1}):
   with self.assertRaises(ValueError): plan.validate_inputs(receipt,broken,intake,protocol,runner)
  with self.assertRaises(ValueError): plan.validate_inputs(receipt,proof,intake,{**protocol,'approval':'PROPOSED'},runner)
  with self.assertRaises(ValueError): plan.validate_inputs({**receipt,'sourceQualifiedIds':ids[:-1]},proof,intake,protocol,runner)


if __name__=='__main__': unittest.main()
