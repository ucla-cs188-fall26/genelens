import importlib.util
import pathlib
import unittest
import numpy as np

spec=importlib.util.spec_from_file_location('qc',pathlib.Path(__file__).with_name('describe-sgdp-source-qc.py'))
qc=importlib.util.module_from_spec(spec)
spec.loader.exec_module(qc)


class SourceQCContracts(unittest.TestCase):
    def fixture(self):
        dosage=np.array([[0,1,2,3]],dtype=np.uint8)
        pl=np.array([[[0,30,60],[40,0,30],[0,0,20],[30,0,40]]],dtype=np.int32)
        ad=np.full((1,4,2),10,dtype=np.int32)
        gp=np.array([[[1.,0,0],[0,1.,0],[0,0,1.],[0,1.,0]]],dtype=np.float32)
        return dosage,pl,np.zeros_like(pl,dtype=np.uint8),ad,np.zeros_like(ad,dtype=np.uint8),gp,np.zeros_like(gp,dtype=np.uint8)

    def test_numberG_ties_missing_and_no_absenceREF(self):
        args=self.fixture()
        counts=qc.observations(*args)
        self.assertEqual(counts['imputedGTCalled'].tolist(),[1,1,1,0])
        self.assertEqual(counts['uniquePL'].tolist(),[1,1,0,1])
        self.assertEqual(counts['PL20AD10ConcordantGT'].tolist(),[1,1,0,0])
        self.assertEqual(counts['PL20AD10MissingImputedGT'].tolist(),[0,0,0,1])
        args[2][0,0,:]=3
        args[4][0,0,:]=3
        args[6][0,0,:]=3
        counts=qc.observations(*args)
        self.assertEqual(counts['PLAbsent'].tolist(),[1,0,0,0])
        self.assertEqual(counts['PL20AD10Informative'].tolist(),[0,1,0,1])

    def test_invalid_gp_observed_not_silently_confidence(self):
        args=self.fixture()
        args[6][0,1,:]=4
        counts=qc.observations(*args)
        self.assertEqual(counts['GPInvalid'].tolist(),[0,1,0,0])
        self.assertEqual(counts['GPmaxAtLeastPoint9'].tolist(),[1,0,1,1])
        args[0][0,0]=4
        with self.assertRaises(ValueError):
            qc.observations(*args)

    def test_population_counts_preserve_people_and_geography(self):
        records=[{'id':name,'population':'PublishedPopulation','region':'America','counts':{'imputedGTCalled':value},
                  'fixedSiteImputedCallRate':value/23770,'fixedSitePL20AD10Rate':value/23770} for name,value in (('a',20),('b',10))]
        result=qc.aggregate(records)
        self.assertEqual(result[0]['samples'],2)
        self.assertEqual(result[0]['counts']['imputedGTCalled'],30)
        self.assertEqual(result[0]['sampleIds'],['a','b'])
        self.assertNotIn('ancestry',result[0])


if __name__=='__main__':
    unittest.main()
