import importlib.util
import pathlib
import unittest
import tempfile
import sys
from unittest.mock import patch
import numpy as np

spec=importlib.util.spec_from_file_location('q1',pathlib.Path(__file__).with_name('q1-screen-source.py'))
q1=importlib.util.module_from_spec(spec); spec.loader.exec_module(q1)

class SourceTests(unittest.TestCase):
    def test_caller_only_literal_numberg_and_missing(self):
        pl=np.array([[[0,20,50],[50,0,20],[50,20,0],[0,0,40]]],dtype=np.int32)
        ad=np.full((1,4,2),5,dtype=np.int32)
        pm=np.zeros_like(pl,dtype=np.uint8); am=np.zeros_like(ad,dtype=np.uint8)
        self.assertEqual(q1.caller_dosages(pl,ad,pm,am).tolist(),[[0,1,2,3]])
        pm[0,0,:]=3
        self.assertEqual(q1.caller_dosages(pl,ad,pm,am)[0,0],3)
        with self.assertRaises(ValueError): q1.caller_dosages(pl.astype(float),ad,pm,am)
    def test_pairwise_common_and_official_equation(self):
        matrix=np.zeros((2,23770),dtype=np.uint8)
        matrix[:,::3]=1
        rows=list(q1.pair_rows(['1KG:A','SGDP:B'],matrix))
        self.assertEqual(rows[0]['common'],23770)
        self.assertEqual(rows[0]['hetA'],7924)
        self.assertAlmostEqual(rows[0]['coefficient'],.5)
        matrix[1,:2500]=3
        self.assertIsNone(list(q1.pair_rows(['1KG:A','SGDP:B'],matrix))[0]['coefficient'])
    def test_incomplete_authority_rejected_before_access(self):
        with self.assertRaises(ValueError): q1.verify_intake({}, {}, q1.protocol.PROPOSED)
    def test_synthetic_readonly_matrix_missing_not_reference(self):
        with tempfile.TemporaryDirectory(prefix='q1-fixture-',dir='D:/BioLens-Verification-Archive') as folder:
            reference=np.zeros((23770,1),dtype=np.uint8)
            pl=np.zeros((23770,1,3),dtype=np.int32); pl[:,:,1:]=40
            ad=np.full((23770,1,2),5,dtype=np.int32)
            pm=np.zeros_like(pl,dtype=np.uint8); am=np.zeros_like(ad,dtype=np.uint8)
            pm[0]=3
            for array in (reference,pl,ad,pm,am): array.flags.writeable=False
            result=q1.construct_simulated_matrix(pathlib.Path(folder)/'new',reference,pl,ad,pm,am,['A'],['B'])
            matrix=np.load(result['path'],mmap_mode='r')
            self.assertEqual(result['ids'],['1KG:A','SGDP:B'])
            self.assertEqual(matrix[1,0],3)
            self.assertEqual(matrix[1,1],0)
            self.assertEqual(result['sha256'],q1.sha(result['path']))
            del matrix
    def test_watchdog_arguments_and_nonzero_child(self):
        with self.assertRaises(ValueError): q1.bounded_child([sys.executable,'-c','raise SystemExit(2)'])
        with self.assertRaises(ValueError): q1.bounded_child([sys.executable],seconds=301)
    def test_real_path_and_overflow_mask_inputs_blocked(self):
        with self.assertRaises(ValueError): q1.construct_matrix(None,True)
        pl=np.zeros((1,1,3),dtype=np.uint64); ad=np.zeros((1,1,2),dtype=np.int32)
        pm=np.zeros((1,1,3),dtype=np.uint8); am=np.zeros((1,1,2),dtype=np.uint8)
        with self.assertRaises(ValueError): q1.caller_dosages(pl,ad,pm,am)
        pl=pl.astype(np.int32); pm[0,0,0]=5
        with self.assertRaises(ValueError): q1.caller_dosages(pl,ad,pm,am)
    def test_lowlevel_real_false_cannot_bypass_authority(self):
        with patch.object(pathlib.Path,'mkdir',side_effect=AssertionError('filesystem write')):
            for token in (None,True,False):
                with self.assertRaises(ValueError):
                    q1._construct(None,None,None,None,None,None,None,None,False,token)

if __name__=='__main__': unittest.main()
