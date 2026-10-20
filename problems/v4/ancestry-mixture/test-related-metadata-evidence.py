"""Synthetic only. No source dataset reads, network, kinship decisions or split."""
import copy
import hashlib
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('relationship_graph',Path(__file__).with_name('identifier-evidence-graph-v2.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
RAW=b'generated-only original metadata bytes'


def pair(partner,kin=.1,ibd2=-.02):
    return {'s':partner,'kin':kin,'ibd0':.6,'ibd1':.42,'ibd2':ibd2}


def diagnostic():
    def row(identifier,line,pairs,flag=False):
        return {'sourceSampleId':identifier,'metadataLine':line,'project':'HGDP',
                'population':'unadjudicated','related':flag,'highQuality':False,'relatedSamples':pairs}
    return {'inventory':[{'sourceSampleId':'HGDP-A','candidate':True,'metadata':row('HGDP-A',2,[pair('TECH-B')])},
                         {'sourceSampleId':'TECH-B','candidate':False,'metadata':row('TECH-B',3,[pair('HGDP-C')])}],
            'metadataOnlyRows':[row('HGDP-C',4,[])],'allCandidateIds':['HGDP-A','HGDP-C'],
            'basePanelRows':[],
            'opaqueSgdpMetadataRows':[{'SGDP_ID':'S_background','Population_ID':'background',
                'Region':'unadjudicated','Illumina_ID':'TECH-B','Sample_ID':'opaque',
                'Sample_ID(Aliases)':'unparsed;aliases','Embargo':'DO_NOT_USE'}],
            'sgdpRepresentationEdges':[],
            'inputPins':{'metadata':{'bytes':len(RAW),'sha256':hashlib.sha256(RAW).hexdigest()}}}


class RelatedMetadataEvidence(unittest.TestCase):
    def result(self,data=None):return m.graph(diagnostic()if data is None else data)
    def test_false_flag_positive_edges_preserve_raw_negative_values_and_identity_graph(self):
        original=self.result();before=copy.deepcopy(original)
        result=m.with_related_sample_evidence(original,RAW);evidence=result['relationshipEvidence']
        self.assertEqual(original,before)
        for field in ('nodes','edges','components','sourceInventories'):self.assertEqual(result[field],before[field])
        self.assertEqual(len(evidence['observations']),2)
        first=evidence['observations'][0]
        self.assertIs(first['sourceRelatedFlag'],False)
        self.assertEqual(first['raw'],pair('TECH-B'));self.assertEqual(first['raw']['ibd2'],-.02)
        self.assertEqual(first['pointer'],['inventory',0,'metadata','relatedSamples',0]);self.assertEqual(first['metadataLine'],2)
        for key in ('numericThresholdApplied','canonicalDonorsChosen','relatednessClosureProved','eligibilityGranted','sealApproved','fitApproved'):self.assertIs(evidence[key],False)

    def test_excluded_background_and_metadata_only_bridges_remain_in_connectivity(self):
        result=m.with_related_sample_evidence(self.result(),RAW);evidence=result['relationshipEvidence']
        indexes={node[2]:index for index,node in enumerate(result['nodes'])if node[0]in ('metadata','sgdp')}
        component=next(group for group in evidence['conservativeEvidenceComponents']if indexes['HGDP-A']in group)
        for identifier in ('TECH-B','HGDP-C','S_background'):self.assertIn(indexes[identifier],component)
        self.assertEqual(sorted(index for group in evidence['conservativeEvidenceComponents']for index in group),list(range(len(result['nodes']))))
        self.assertIn('restricted-or-unresolved-permission',result['nodes'][indexes['S_background']][4])

    def test_population_quality_candidate_labels_do_not_change_relationship_connectivity(self):
        data=diagnostic();original=m.with_related_sample_evidence(self.result(data),RAW)
        for item in data['inventory']:
            item['candidate']=not item['candidate'];item['metadata']['population']='different';item['metadata']['highQuality']=True
        data['metadataOnlyRows'][0]['population']='another'
        changed=m.with_related_sample_evidence(self.result(data),RAW)
        self.assertEqual(original['relationshipEvidence']['conservativeEvidenceComponents'],changed['relationshipEvidence']['conservativeEvidenceComponents'])
        self.assertEqual(original['relationshipEvidence']['observations'],changed['relationshipEvidence']['observations'])

    def test_reciprocal_duplicate_and_unknown_endpoints_preserve_each_observation(self):
        data=diagnostic();data['inventory'][0]['metadata']['relatedSamples'] += [pair('TECH-B'),pair('literal-unknown')]
        data['inventory'][1]['metadata']['relatedSamples'] += [pair('HGDP-A'),pair('literal-unknown')]
        result=m.with_related_sample_evidence(self.result(data),RAW);evidence=result['relationshipEvidence']
        self.assertEqual(len(evidence['observations']),6);self.assertEqual(len(evidence['externalNodes']),1)
        self.assertEqual(evidence['externalNodes'][0]['sourceSampleId'],'literal-unknown')
        self.assertEqual(evidence['externalNodeIndexStart'],len(result['nodes']))
        self.assertEqual(len({tuple(item['pointer'])for item in evidence['observations']}),6)
        self.assertNotIn('canonicalDonorId',evidence['externalNodes'][0])

    def test_null_empty_related_flags_do_not_establish_independence_or_erase_pairs(self):
        data=diagnostic();data['inventory'][0]['metadata']['related']=None;data['metadataOnlyRows'][0]['relatedSamples']=None
        evidence=m.with_related_sample_evidence(self.result(data),RAW)['relationshipEvidence']
        self.assertEqual(len(evidence['observations']),2);self.assertEqual(evidence['rows'][-1]['status'],'not-recorded')
        data['metadataOnlyRows'][0]['relatedSamples']=[]
        self.assertEqual(m.with_related_sample_evidence(self.result(data),RAW)['relationshipEvidence']['rows'][-1]['status'],'reported-empty-not-independence')

    def test_raw_content_pin_and_bounds_are_not_origin_authentication(self):
        original=self.result()
        for raw in (b'wrong',b'',bytearray(RAW)):
            with self.assertRaises(ValueError):m.with_related_sample_evidence(original,raw)
        with patch.object(m,'RAW_LIMIT',len(RAW)-1),self.assertRaises(ValueError):m.with_related_sample_evidence(original,RAW)
        altered=copy.deepcopy(original);altered['sourceInventories']['inputPins']['metadata']['bytes']+=1
        with self.assertRaises(ValueError):m.with_related_sample_evidence(altered,RAW)
        source=m.with_related_sample_evidence(original,RAW)['relationshipEvidence']['source']
        self.assertEqual(source['sha256'],hashlib.sha256(RAW).hexdigest());self.assertEqual(source['bytes'],len(RAW))
        self.assertIs(source['sourceOriginVerified'],False);self.assertIs(source['parsedRowDerivationIndependentlyVerified'],False)

    def test_malformed_partner_numeric_and_flag_records_reject_without_truncation(self):
        for invalid in ({'s':'x'},pair(''),pair('x',kin=True),pair('x',kin=float('nan')),{**pair('x'),'unknown':'extra'}):
            data=diagnostic();data['inventory'][0]['metadata']['relatedSamples']=[invalid]
            with self.subTest(invalid=invalid),self.assertRaises(ValueError):m.with_related_sample_evidence(self.result(data),RAW)
        data=diagnostic();data['inventory'][0]['metadata']['related']='false'
        with self.assertRaises(ValueError):m.with_related_sample_evidence(self.result(data),RAW)
        original=self.result()
        with patch.object(m,'EDGE_LIMIT',len(original['edges'])+1),self.assertRaises(ValueError):m.with_related_sample_evidence(original,RAW)

    def test_default_graph_remains_without_relationship_claims_or_automatic_execution(self):
        result=self.result()
        self.assertNotIn('relationshipEvidence',result)
        self.assertIs(result['relatednessClosureProved'],False)
        self.assertIs(result['fitApproved'],False)


if __name__=='__main__':unittest.main()
