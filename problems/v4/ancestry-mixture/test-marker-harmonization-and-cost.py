"""Synthetic source fixtures only, no actual markers/index analysis."""
import importlib.util
from pathlib import Path
import unittest
import struct


def module(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    value=importlib.util.module_from_spec(spec); spec.loader.exec_module(value); return value
A=module('harmonization','reciprocal-marker-harmonization-v1.py')
B=module('cost','chr22-tbi-cost-v1.py')


def chain(source='chr1',destination='chr22',negative=False):
    return A.parse_chain(f'chain 1 {source} 100 + 10 20 {destination} 100 {"-" if negative else "+"} 30 40 1\n10\n')


class HarmonizationTests(unittest.TestCase):
    def test_chain_numeric_ascii_id_contract(self):
        for identity in ('arbitrary','-1','١',str(2**64)):
            with self.assertRaisesRegex(ValueError,'Chain ID'):
                A.parse_chain(f'chain 1 chr1 100 + 10 20 chr22 100 + 30 40 {identity}\n10\n')
        A.parse_chain(f'chain 1 chr1 100 + 10 20 chr22 100 + 30 40 {2**64-1}\n10\n')

    def test_multiblock_gap_and_negative_reciprocal_multiplicity(self):
        forward=A.parse_chain('chain 1 chr1 100 + 10 22 chr22 100 - 30 43 1\n5 2 3\n5\n')
        self.assertEqual(A.map_position(forward,'chr1',15),[])
        self.assertEqual(A.map_position(forward,'chr1',16),[])
        self.assertEqual(A.map_position(forward,'chr1',17)[0]['position0'],61)
        reverse=A.parse_chain('chain 1 chr22 100 + 57 70 chr1 100 - 78 90 2\n5 3 2\n5\n')
        result=A.harmonize(['1:18:A:C'],forward,reverse,{('chr1',17):'A'},{('chr22',61):'T'},{'1':'chr1'},expected=1)
        self.assertEqual(result['rows'][0]['status'],'mapped')
        result=A.harmonize(['1:18:A:C'],forward,reverse+reverse,{('chr1',17):'A'},{('chr22',61):'T'},{'1':'chr1'},expected=1)
        self.assertEqual(result['rows'][0]['reason'],'nonunique-or-inexact-reciprocal')
    def test_positive_reciprocal_and_swap(self):
        forward=chain(); reverse=A.parse_chain('chain 1 chr22 100 + 30 40 chr1 100 + 10 20 2\n10\n')
        result=A.harmonize(['1:11:A:C'],forward,reverse,{('chr1',10):'A'},{('chr22',30):'C'},{'1':'chr1'},expected=1)
        self.assertEqual(result['rows'][0]['status'],'mapped')
        self.assertTrue(result['rows'][0]['dosageSwap'])
        self.assertEqual(A.transform_dosage(0,True),2)
        self.assertIsNone(A.transform_dosage(None,True))

    def test_negative_chain_reverse_coordinate_and_complement(self):
        forward=chain(negative=True)
        reverse=A.parse_chain('chain 1 chr22 100 + 60 70 chr1 100 - 80 90 2\n10\n')
        result=A.harmonize(['1:11:A:T'],forward,reverse,{('chr1',10):'A'},{('chr22',69):'T'},{'1':'chr1'},expected=1)
        row=result['rows'][0]
        self.assertEqual(row['status'],'mapped')
        self.assertEqual(row['forward']['position0'],69)
        self.assertTrue(row['complement'])
        self.assertFalse(row['dosageSwap'])

    def test_nonunique_gap_missing_reference_no_substitution(self):
        forward=chain(); reverse=[]
        markers=['1:11:A:T','1:25:A:C','unknown:11:A:C','bad']
        result=A.harmonize(markers,forward,reverse,{}, {},{'1':'chr1'},expected=4)
        self.assertEqual([r['originalMarker'] for r in result['rows']],markers)
        self.assertTrue(all(r['status']=='missing' for r in result['rows']))
        result=A.harmonize(['1:11:A:T'],forward+forward,[],{}, {},{'1':'chr1'},expected=1)
        self.assertEqual(result['rows'][0]['reason'],'nonunique-or-absent-forward')

    def test_chain_bounds_terminal_and_denominator(self):
        for text in ('chain 1 chr1 100 + 10 20 chr22 100 + 30 40 1\n9\n',
                     'chain 1 chr1 100 + 10 20 chr22 100 + 30 40 1\n10 -1 0\n'):
            with self.assertRaises(ValueError): A.parse_chain(text)
        with self.assertRaises(ValueError): A.harmonize([],[],[],{}, {},{})
        with self.assertRaises(ValueError): A.require_authority()


class CostTests(unittest.TestCase):
    def binary_index(self,bins=None,name=b'chr22',config=(2,1,2,0,35,0)):
        bins=[(0,[(100<<16,200<<16)]),(37450,[(0,300<<16),(2**63,1)])] if bins is None else bins
        names=name+b'\0'
        return (b'TBI\x01'+struct.pack('<i6ii',1,*config,len(names))+names+struct.pack('<i',len(bins))
                +b''.join(struct.pack('<Ii',number,len(pairs))+b''.join(struct.pack('<2Q',*pair) for pair in pairs)
                         for number,pairs in bins)+struct.pack('<iQ',1,0))

    def test_real_binary_tbi_pseudocounts_and_ordinary_offsets(self):
        index=B.parse_tbi(self.binary_index())
        self.assertEqual(index['chr22']['bins'][37450][1],(2**63,1))
        result=B.cost(self.ledger([1]),index)
        self.assertEqual(len(result['markerChunkLinks']),1)
        self.assertEqual(result['markerChunkLinks'][0][1],0)
        self.assertEqual(index['chr22']['linear'],[0])

    def test_binary_tbi_config_names_truncation_trailing_duplicates_forbidden(self):
        valid=self.binary_index()
        fixtures=[self.binary_index(config=(0,1,2,0,35,0)),self.binary_index(name=b'22'),
                  valid[:-1],valid+b'junk',self.binary_index(bins=[(0,[]),(0,[])]),
                  self.binary_index(bins=[(37449,[])]),self.binary_index(bins=[(37451,[])]),
                  self.binary_index(bins=[(37450,[(0,1)])]),
                  self.binary_index(bins=[(0,[(2,1)])]),
                  self.binary_index(bins=[(0,[((B.FILE_SIZE+1)<<16,(B.FILE_SIZE+1)<<16)])])]
        for raw in fixtures:
            with self.assertRaises(ValueError): B.parse_tbi(raw)
        with self.assertRaises(ValueError): B.parse_tbi(b'x'*(2*1024*1024+1))
        self.assertEqual(set(B.parse_tbi(valid+struct.pack('<Q',0))),{'chr22'})

    def test_binary_tbi_bad_pseudo_offset_not_count(self):
        # Huge count pair is valid; huge FIRST virtualoffsetpair is not.
        raw=self.binary_index(bins=[(37450,[((B.FILE_SIZE+1)<<16,(B.FILE_SIZE+1)<<16),(2**63,1)])])
        with self.assertRaisesRegex(ValueError,'offset'): B.parse_tbi(raw)

    def test_physical_splitting_count_and_disjoint_gap_not_merged(self):
        index={'chr22':{'bins':{0:[(0,2*1024*1024<<16),(4*1024*1024<<16,4*1024*1024<<16)]},'linear':[]}}
        result=B.cost(self.ledger([1]),index)
        self.assertEqual(result['logicalUnionCount'],2)
        self.assertEqual(result['physicalRequestUpperBoundCount'],4)
    def ledger(self,positions):
        return {'rows':[{'slot':i,'status':'mapped','forward':{'contig':'chr22','position0':p}} for i,p in enumerate(positions)]}
    def test_shared_duplicate_overlap_union_not_permarker(self):
        index={'chr22':{'bins':{0:[(100<<16,200<<16)],4681:[(150<<16,250<<16)]},'linear':[0]}}
        result=B.cost(self.ledger([1,2]),index)
        self.assertEqual(result['compressedUnions'],[[100,250+65536]])
        self.assertEqual(len(result['markerChunkLinks']),4)
        self.assertEqual(result['uniqueCompressedUpperBoundBytes'],250+65536-100)
    def test_bin_boundary_missing_not_ref_and_caps(self):
        self.assertEqual(B.reg2bins(16383)[-1],4681)
        self.assertEqual(B.reg2bins(16384)[-1],4682)
        result=B.cost(self.ledger([1]),{'chr22':{'bins':{},'linear':[]}})
        self.assertEqual(result['markerStatuses'][0][1],'no-index-candidate-unknown-call')
        self.assertFalse(result['missingIsReference'])
        with self.assertRaises(ValueError): B.cost(self.ledger([1]),{})
        with self.assertRaises(ValueError): B.require_authority()
    def test_linear_lowerbound_pseudobin_excluded_link_cap(self):
        index={'chr22':{'bins':{0:[(1,2)],37450:[(0,1),(2**63,1)]},'linear':[3]}}
        self.assertEqual(B.cost(self.ledger([1]),index)['markerChunkLinks'],[])
        index['chr22']['linear']=[0]
        with self.assertRaisesRegex(ValueError,'link cap'): B.cost(self.ledger([1]),index,link_cap=0)
    def test_offset_bounds_and_endpoint_clip(self):
        with self.assertRaises(ValueError): B.virtual((B.FILE_SIZE+1)<<16)
        index={'chr22':{'bins':{0:[((B.FILE_SIZE-10)<<16,B.FILE_SIZE<<16)]},'linear':[]}}
        result=B.cost(self.ledger([1]),index)
        self.assertEqual(result['uniqueCompressedUpperBoundBytes'],10)


if __name__=='__main__': unittest.main()
