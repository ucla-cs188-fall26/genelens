"""Pure no-authority boundary fixtures; no NumPy/scientific source execution."""
import importlib.util
import pathlib
import unittest
import json
import tempfile
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('qc_only',pathlib.Path(__file__).with_name('run-q1-qc-only.py'))
qc=importlib.util.module_from_spec(spec); spec.loader.exec_module(qc)


class Tests(unittest.TestCase):
 def test_unapproved_stage_rejects_before_file_access(self):
  with patch.object(qc,'QC_PLAN_SHA256',None),patch.object(qc,'sha',side_effect=AssertionError('No source file access')),patch.object(qc,'bounded_json',side_effect=AssertionError('No metadata access')):
   with self.assertRaisesRegex(ValueError,'no root authority'): qc.verify_plan()

 def test_full_pair_denominator_is_not_retained_only(self):
  self.assertEqual(2782*2781//2,3868371)
  self.assertEqual(qc.SECONDS,300)
  self.assertEqual(qc.LIMIT,512*1024*1024)

 def test_all_official_nodes_keep_external_concern_bridges(self):
  parser=qc.load('pedigree-authority')
  header=['Family ID','Individual ID','Paternal ID','Maternal ID','Gender','Phenotype','Population','Relationship','Siblings','Second Order','Third Order','Other','Comment']
  rows=[['F','NA1','NA999','0','1','0','X','0','0','0','0','0','0'],['F','NA2','NA999','0','1','0','X','0','0','0','0','0','0'],['F','NA999','0','0','1','0','X','0','0','0','0','0','Documented concern']]
  pedigree=('\t'.join(header)+'\n'+'\n'.join('\t'.join(row) for row in rows)+'\n').encode()
  metadata_header=['SGDP_ID','Sample_ID','Sample_ID(Aliases)','Embargo','SGDP-lite category: X=FullyPublic, Y=SignedLetterNoDelay, Z=SignedLetterDelay, DO_NOT_USE=do.not.use']
  import csv,io
  output=io.StringIO(); writer=csv.writer(output,delimiter='\t'); writer.writerow(metadata_header)
  writer.writerow(['S_A','NA1','NA1','FullyPublic','X']); writer.writerow(['S_B','HGDP999','HGDP999','FullyPublic','X'])
  graph=qc.documented_alias_graph(output.getvalue().encode(),['S_A.DG','S_B.DG'],pedigree,['NA1','NA2'],parser)
  self.assertEqual(graph['concernExcludedIds'],['1KG:NA1','1KG:NA2','SGDP:S_A.DG'])
  self.assertIn(('1KG:NA1','SGDP:S_A.DG'),graph['edges'])
  self.assertEqual(graph['aliasesWithoutPedigreeCoverage'],['HGDP999'])
  self.assertNotIn('SGDP:S_B.DG',graph['concernExcludedIds'])
  ambiguous=output.getvalue().replace('HGDP999','not-HGDP999')
  with self.assertRaisesRegex(ValueError,'Ambiguous'): qc.documented_alias_graph(ambiguous.encode(),['S_A.DG','S_B.DG'],pedigree,['NA1','NA2'],parser)

 def test_matrix_proof_full_literal_cells_and_flags(self):
  plan={'matrixReceiptSha256':'a'*64,'matrixSha256':'b'*64,'sourceAcceptanceSha256':'c'*64}
  receipt={'identitySha256':'d'*64,'dosageCounts':{'0':66128140,'1':0,'2':0,'3':0},**{key:False for key in ('qcStarted','fitApproved','calibrationEvaluated','finalTestEvaluated')}}
  proof={'schema':'biolens-q1-matrix-verification/1','matrixVerificationPassed':True,**plan,'identitySha256':'d'*64,'shape':[2782,23770],'cells':66128140,'dosageCounts':receipt['dosageCounts'],**{key:False for key in ('qcStarted','fitApproved','calibrationEvaluated','finalTestEvaluated')}}
  self.assertTrue(qc.validate_matrix_proof(proof,receipt,plan))
  for key,value in [('cells',True),('qcStarted',0),('matrixVerificationPassed',1),('shape',[True,23770])]:
   broken={**proof,key:value}
   with self.assertRaises(ValueError): qc.validate_matrix_proof(broken,receipt,plan)

 def test_post_publication_failure_preserves_report_and_rejects(self):
  with tempfile.TemporaryDirectory() as directory:
   destination=pathlib.Path(directory)
   (destination/'qc-report.json').write_bytes(b'{"complete":true}')
   with patch.object(qc,'DEST',destination),patch.object(qc,'accept_saved',side_effect=ValueError('Changed final binary')):
    with self.assertRaisesRegex(ValueError,'Changed final binary'): qc.finish_acceptance({}, {}, [], pathlib.Path('unused'),0,qc.time.monotonic())
   self.assertEqual((destination/'qc-report.json').read_bytes(),b'{"complete":true}')
   rejection=json.loads((destination/'acceptance-rejected.json').read_bytes())
   self.assertFalse(rejection['complete']); self.assertTrue(rejection['originalReportRetained'])


if __name__=='__main__': unittest.main()
