import copy
import importlib.util
import pathlib
import unittest
import numpy as np

spec=importlib.util.spec_from_file_location('audit',pathlib.Path(__file__).with_name('audit-sgdp-extraction.py'))
audit=importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class IndependentAuditContracts(unittest.TestCase):
    def fixture(self):
        plan={'chromosomes':[{'chromosome':'1','bcfTotalBytes':100,'bcfEtag':'pinned'}]}
        header={'kind':'header','priorRequests':157,'priorBytes':35504604,'planSha256':audit.PLAN_SHA}
        reserve={'kind':'request-reserved','chromosome':'1','start':0,'end':3,'chargedBytes':4}
        receipt={'kind':'range-complete','key':'1:0:3','url':'https://sharehost.hms.harvard.edu/genetics/reich_lab/sgdp/phased_data2021/chr.sgdp.pub.1.bcf',
                 'etag':'pinned','bytes':4,'sha256':'fixture'}
        footer={'kind':'footer','state':'complete-fixed-extraction'}
        return [header,reserve,receipt,footer],plan

    def test_reserved_response_source_and_caps(self):
        events,plan=self.fixture()
        result=audit.ledger(events,plan)
        self.assertEqual(result['requests'],158)
        self.assertEqual(result['chargedBytes'],35504608)
        self.assertEqual(result['maximumOutstandingReservations'],1)
        for field,value in (('etag','foreign'),('bytes',True),('url','https://foreign.invalid')):
            changed=copy.deepcopy(events)
            changed[2][field]=value
            with self.assertRaises(ValueError):
                audit.ledger(changed,plan)
        changed=copy.deepcopy(events)
        changed[1]['chargedBytes']=4.0
        with self.assertRaises(ValueError):
            audit.ledger(changed,plan)
        with self.assertRaises(ValueError):
            audit.ledger([events[0],events[2],events[-1]],plan)

    def test_max2_and_incomplete_footer(self):
        events,plan=self.fixture()
        extra=[{**events[1],'start':i*4,'end':i*4+3} for i in range(3)]
        receipts=[{**events[2],'key':f'1:{i*4}:{i*4+3}'} for i in range(3)]
        with self.assertRaises(ValueError):
            audit.ledger([events[0],*extra,*receipts,events[-1]],plan)
        with self.assertRaises(ValueError):
            audit.ledger(events[:-1],plan)
        contradictory={'kind':'interval-complete','lastCompletePosition':10,
                       'targetStatuses':[{'row':0,'marker':'1:10:A:G','status':'absent','observedAlleles':[]}]}
        with self.assertRaises(ValueError):
            audit.ledger([*events[:-1],contradictory,events[-1]],plan)

    def test_all_fixed_sites_missing_stay3(self):
        sites=[f'1:{position}:A:G' for position in range(1,23771)]
        states=[{'marker':site,'status':'absent','observedAlleles':[]} for site in sites]
        dosage=np.full((23770,278),3,dtype=np.uint8)
        self.assertEqual(audit.validate_states(states,sites,dosage),{'absent':23770})
        dosage[0,0]=0
        with self.assertRaises(ValueError):
            audit.validate_states(states,sites,dosage)
        dosage[0,0]=3
        states[0]['status']='unresolved'
        with self.assertRaises(ValueError):
            audit.validate_states(states,sites,dosage)
        states[0]={'marker':sites[0],'status':'present','observedAlleles':[['A','C']]}
        with self.assertRaises(ValueError):
            audit.validate_states(states,sites,dosage)
        with self.assertRaises(ValueError):
            audit.validate_states(states[:-1],sites,dosage)

    def test_caller_likelihood_comparison_ties_and_missing(self):
        dosage=np.array([[0,1,2,3]],dtype=np.uint8)
        pl=np.array([[[0,30,60],[30,0,50],[0,0,20],[20,0,30]]],dtype=np.int32)
        mask=np.zeros_like(pl,dtype=np.uint8)
        ad=np.full((1,4,2),10,dtype=np.int32)
        ad_mask=np.zeros_like(ad,dtype=np.uint8)
        gp=np.array([[[1.,0,0],[0,1.,0],[0,0,1.],[0,1.,0]]],dtype=np.float32)
        result=audit.caller_qc(dosage,pl,mask,ad,ad_mask,gp,mask)
        self.assertEqual(result['uniqueCallerPLComparedWithGT'],2)
        self.assertEqual(result['uniqueCallerPLAgreesGT'],2)
        self.assertEqual(result['PL20AD10MissingImputedGT'],1)
        self.assertEqual(result['PL20AD10Informative'],3)
        self.assertEqual(result['GPmaxAtLeastPoint9'],4)
        mask[0,0,:]=1
        result=audit.caller_qc(dosage,pl,mask,ad,ad_mask,gp,np.zeros_like(mask))
        self.assertEqual(result['PL20AD10Informative'],2)


if __name__=='__main__':
    unittest.main()
