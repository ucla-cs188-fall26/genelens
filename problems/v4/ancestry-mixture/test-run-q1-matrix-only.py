import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('matrix_runner',pathlib.Path(__file__).with_name('run-q1-matrix-only.py'))
runner=importlib.util.module_from_spec(spec); spec.loader.exec_module(runner)

class RunnerTests(unittest.TestCase):
    def test_import_and_foreign_destination_are_inert(self):
        with patch.object(pathlib.Path,'resolve',side_effect=AssertionError('filesystem access')):
            with self.assertRaises(ValueError): runner.validate_destination('D:/foreign')
    def test_actual_encoded_combined_reservation(self):
        with tempfile.TemporaryDirectory() as directory:
            path=pathlib.Path(directory)/'receipt.json'
            with self.assertRaises(ValueError): runner.publish(path,{'complete':True},runner.LIMIT)
            self.assertFalse(path.exists())
            runner.publish(path,{'complete':False},0)
            with self.assertRaises(FileExistsError): runner.publish(path,{},0)
    def test_thread_guard_precedes_data_loading(self):
        with patch.dict(runner.os.environ,{name:'2' for name in runner.THREADS}), patch.object(runner,'load_source',side_effect=AssertionError('source loaded')):
            with self.assertRaises(ValueError): runner.worker()
    def test_receipt_cannot_claim_qc_or_omit_cells(self):
        ids=sorted([f'1KG:{i:04}' for i in range(2504)]+[f'SGDP:{i:04}' for i in range(278)])
        receipt={'schema':'biolens-q1-matrix-only/1','complete':True,'shape':[2782,23770],
                 'dtype':'uint8','unknownDosage':3,'sourceQualifiedIds':ids,
                 'identitySha256':runner.hashlib.sha256(runner.json.dumps(ids,separators=(',',':')).encode()).hexdigest(),
                 'dosageCounts':{'0':2782*23770,'1':0,'2':0,'3':0},'matrixBytes':2782*23770+128,
                 'matrixSha256':'a'*64,'rootAcceptanceSha256':'b'*64,'elapsedSeconds':1.0,
                 'qcStarted':False,'fitApproved':False,'calibrationEvaluated':False,'finalTestEvaluated':False}
        self.assertTrue(runner.validate_receipt(receipt))
        receipt['qcStarted']=True
        with self.assertRaises(ValueError): runner.validate_receipt(receipt)
        receipt['qcStarted']=False; receipt['dosageCounts']['3']=True
        with self.assertRaises(ValueError): runner.validate_receipt(receipt)

if __name__=='__main__': unittest.main()
