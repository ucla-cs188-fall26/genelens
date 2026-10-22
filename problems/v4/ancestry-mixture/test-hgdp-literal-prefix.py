"""Synthetic literal-retention contract ONLY; no data IO or scientific acceptance.

Exercises the existing pure first-record parser and its synthetic BGZF fixture.
The added evidence is opaque text, never QC, eligibility or assembly approval.
"""
import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location('literal_prefix_fixture',Path(__file__).with_name('test-hgdp-gt-prefix.py'))
fixture=importlib.util.module_from_spec(spec);spec.loader.exec_module(fixture)
m=fixture.m


def synthetic(*,formats='GQ:GT:DP',cell='.:0|1:17',quality='.',info='AC=1;FLAG',filter_value='PASS'):
 header,row=fixture.fixture(formats=formats,gt=cell)
 declarations=['##FORMAT=<ID=GQ,Number=1,Type=Integer,Description="Literal quality, not a threshold">',
               '##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">',
               '##FORMAT=<ID=DP,Number=1,Type=Integer,Description="Depth">']
 header=header.replace(b'#CHROM',('\n'.join(declarations)+'\n#CHROM').encode(),1)
 fields=row.rstrip(b'\n').decode().split('\t');fields[5:8]=[quality,filter_value,info]
 return header,('\t'.join(fields)+'\n').encode(),declarations


class LiteralTests(unittest.TestCase):
 def test_reordered_format_preserves_literal_fields_and_original_genotype_exactly(self):
  header,row,declarations=synthetic(quality='2.50e1',filter_value='LowQual;Other',info='AC=1;FLAG;NOTE=a,b')
  result=fixture.inspect(header+row,['HGDP00000'])
  self.assertEqual(result['record']['samples'],{'HGDP00000':{'sourceSampleId':'HGDP00000','status':'called','GT':'0|1','dosage':1,'phased':True}})
  self.assertEqual(result['record']['quality'],'2.50e1')
  self.assertEqual(result['record']['filter'],'LowQual;Other')
  self.assertEqual(result['record']['info'],'AC=1;FLAG;NOTE=a,b')
  self.assertEqual(result['formatDeclarations'],declarations)
  self.assertEqual(result['record']['formatEvidence'],{'HGDP00000':{'sourceSampleId':'HGDP00000','rawCell':'.:0|1:17','values':['.','0|1','17']}})
  self.assertEqual(m.literal_format_field(result['record'],'HGDP00000','GQ'),{'present':True,'literal':'.'})
  with self.assertRaises(KeyError):m.literal_format_field(result['record'],'HGDP99999','GQ')
  with self.assertRaises(KeyError):m.literal_format_field(result['record'],'HGDP00000','UNDECLARED')
  for flag in ('scientificAcceptance','fitApproved','eligibilityAssessed','sourceAssemblyVerified'):
   self.assertIs(result[flag],False)

 def test_explicit_missing_trailing_absence_and_whole_missing_cell_remain_distinct(self):
  for cell,dp_present,dp_literal in [('0/1:.',True,'.'),('0/1',False,None),('.',False,None)]:
   with self.subTest(cell=cell):
    header,row,_=synthetic(formats='GT:DP',cell=cell)
    result=fixture.inspect(header+row,['HGDP00000'])
    evidence=result['record']['formatEvidence']['HGDP00000']
    self.assertEqual(evidence['rawCell'],cell)
    self.assertEqual(evidence['values'],cell.split(':'))
    self.assertEqual(m.literal_format_field(result['record'],'HGDP00000','DP'),{'present':dp_present,'literal':dp_literal})
    self.assertEqual(m.literal_format_field(result['record'],'HGDP00000','GT'),{'present':True,'literal':cell.split(':')[0]})
    if cell=='.':self.assertIsNone(result['record']['samples']['HGDP00000']['dosage'])

 def test_exact_mapping_and_first_record_only_do_not_expose_unrequested_sample_cells(self):
  header,row,_=synthetic();mapping={'HGDP99999':'HGDP00000'}
  result=fixture.inspect(header+row+b'not-a-second-record\n',['HGDP99999','HGDP99998'],source_id_map={**mapping,'HGDP99998':'absent-alias'},mapping_sha256=m.digest(m.mapping_bytes({**mapping,'HGDP99998':'absent-alias'})))
  self.assertEqual(set(result['record']['formatEvidence']),{'HGDP99999'})
  self.assertEqual(result['record']['formatEvidence']['HGDP99999']['sourceSampleId'],'HGDP00000')
  self.assertEqual(result['missingRequestedIds'],['HGDP99998'])
  self.assertEqual(result['recordsParsed'],1)
  self.assertNotIn('mappedPosition',result['record'])

 def test_unsupported_no_gt_retains_opaque_fields_without_creating_genotypes(self):
  header,row,_=synthetic(formats='DP:GQ',cell='17:.')
  result=fixture.inspect(header+row,['HGDP00000'])
  self.assertEqual(result['status'],'unsupported-no-GT')
  self.assertEqual(result['record']['samples'],{})
  self.assertEqual(result['record']['formatEvidence']['HGDP00000']['values'],['17','.'])
  self.assertEqual(m.literal_format_field(result['record'],'HGDP00000','DP'),{'present':True,'literal':'17'})
  self.assertEqual(m.literal_format_field(result['record'],'HGDP00000','GQ'),{'present':True,'literal':'.'})

 def test_many_declared_keys_do_not_expand_absent_fields_per_requested_sample(self):
  formats=':'.join(['GT']+[f'F{i}' for i in range(9999)])
  header,row,_=synthetic(formats=formats,cell='0/1')
  requested=[f'HGDP{i:05}' for i in range(1000)]
  record=fixture.inspect(header+row,requested)['record']
  self.assertEqual(len(record['format']),10000)
  self.assertEqual(len(record['formatEvidence']),1000)
  self.assertEqual(sum(len(value['values']) for value in record['formatEvidence'].values()),1000)
  self.assertTrue(all(set(value)=={'sourceSampleId','rawCell','values'} for value in record['formatEvidence'].values()))
  self.assertEqual(m.literal_format_field(record,'HGDP00000','F9998'),{'present':False,'literal':None})
  self.assertEqual(record['samples']['HGDP00000'],{'sourceSampleId':'HGDP00000','status':'called','GT':'0/1','dosage':1,'phased':False})


if __name__=='__main__':unittest.main()
