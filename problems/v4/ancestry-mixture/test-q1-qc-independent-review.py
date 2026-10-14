"""Independent small source-contract fixtures; never reads real reference data."""
import ast
import copy
import importlib.util
import pathlib
import subprocess
import tempfile
import unittest
import csv
import io
from unittest.mock import patch

HERE=pathlib.Path(__file__).parent
def load(name):
    spec=importlib.util.spec_from_file_location('review_'+name.replace('-','_'),HERE/(name+'.py'))
    module=importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module
qc=load('run-q1-qc-only'); stream=load('streaming-qc')


class IndependentTests(unittest.TestCase):
    def test_concern_expands_through_later_candidate_edges(self):
        samples={name:{'called':22000,'hets':400} for name in ('A','B','C')}
        rows=[dict(a=a,b=b,common=21500,hetA=400,hetB=400,coefficient=.1 if (a,b)==('B','C') else 0)
              for a,b in stream.canonical_pairs(['A','B','C'])]
        result=stream.consume(samples,rows,stream.protocol.PROPOSED,lambda row:True,
                              lambda count:{'complete':True,'durableCount':count},
                              known_edges=[('A','B')],concern_excluded=['A'])
        self.assertEqual(result['allSourceComponents'],[['A','B','C']])
        self.assertEqual(result['retained'],[])
        self.assertEqual({row['sample'] for row in result['exclusions']},set(samples))

    def matrix_fixture(self):
        plan={'matrixReceiptSha256':'a'*64,'matrixSha256':'b'*64,'sourceAcceptanceSha256':'c'*64}
        counts={'0':2782*23770,'1':0,'2':0,'3':0}
        receipt={'identitySha256':'d'*64,'dosageCounts':counts,
                 **{key:False for key in ('qcStarted','fitApproved','calibrationEvaluated','finalTestEvaluated')}}
        proof={'schema':'biolens-q1-matrix-verification/1','matrixVerificationPassed':True,
               **plan,**receipt,'shape':[2782,23770],'cells':2782*23770}
        return proof,receipt,plan

    def test_boolean_matrix_authority_is_not_integer_counts(self):
        self.assertTrue(qc.validate_matrix_proof(*self.matrix_fixture()))
        for key,value in [('cells',True),('matrixVerificationPassed',1),('shape',[True,23770]),('qcStarted',0)]:
            proof,receipt,plan=self.matrix_fixture(); proof[key]=value
            with self.assertRaises(ValueError): qc.validate_matrix_proof(proof,receipt,plan)

    def test_full_pair_footer_not_retained_subset_or_boolean(self):
        proof={'complete':True,'durableCount':3868371,'combinedBytes':100000000}
        report={'schema':'biolens-q1-combined-source-qc/1','complete':True,'markerCount':23770,
                'sampleCount':2782,'expectedPairs':3868371,'processedPairs':3868371,'unknownPairs':0,
                'durableReceipt':proof,'independentBinaryVerification':copy.deepcopy(proof),
                'elapsedSeconds':1.0,'matrixSha256':'a'*64,'matrixReceiptSha256':'b'*64,'rootPlanSha256':'c'*64,
                **{key:False for key in ('fitApproved','partitioned','frequenciesFitted','calibrationEvaluated','finalTestEvaluated')}}
        self.assertTrue(qc.validate_qc_receipt(report))
        for key,value in [('processedPairs',100),('unknownPairs',False),('sampleCount',True)]:
            bad=copy.deepcopy(report); bad[key]=value
            with self.assertRaises(ValueError): qc.validate_qc_receipt(bad)
        bad=copy.deepcopy(report); bad['durableReceipt']['durableCount']=True
        with self.assertRaises(ValueError): qc.validate_qc_receipt(bad)
        for elapsed in (True,float('nan'),301):
            bad=copy.deepcopy(report); bad['elapsedSeconds']=elapsed
            with self.assertRaises(ValueError): qc.validate_qc_receipt(bad)
        bad=copy.deepcopy(report)
        bad['durableReceipt']['combinedBytes']=-1; bad['independentBinaryVerification']['combinedBytes']=-1
        with self.assertRaises(ValueError): qc.validate_qc_receipt(bad)
        bad=copy.deepcopy(report); bad['matrixSha256']='not-a-hash'
        with self.assertRaises(ValueError): qc.validate_qc_receipt(bad)

    def test_outside_pedigree_concern_and_repository_namespaces(self):
        parser=qc.load('pedigree-authority')
        header=['Family ID','Individual ID','Paternal ID','Maternal ID','Gender','Phenotype','Population','Relationship','Siblings','Second Order','Third Order','Other','Comment']
        rows=[['F','HG1','NA999','0','1','0','X','0','0','0','0','0','0'],
              ['F','HG2','NA999','0','1','0','X','0','0','0','0','0','0'],
              ['F','NA999','0','0','1','0','X','0','0','0','0','0','Outside concern']]
        pedigree=('\t'.join(header)+'\n'+'\n'.join('\t'.join(row) for row in rows)+'\n').encode()
        output=io.StringIO(); writer=csv.writer(output,delimiter='\t')
        writer.writerow(['SGDP_ID','Sample_ID','Sample_ID(Aliases)','Embargo','SGDP-lite category: X=FullyPublic, Y=SignedLetterNoDelay, Z=SignedLetterDelay, DO_NOT_USE=do.not.use'])
        writer.writerow(['S_A','HG1','HG1','FullyPublic','X'])
        writer.writerow(['S_B','HGDP1','HGDP1','FullyPublic','X'])
        graph=qc.documented_alias_graph(output.getvalue().encode(),['S_A.DG','S_B.DG'],pedigree,['HG1','HG2'],parser)
        self.assertEqual(graph['concernExcludedIds'],['1KG:HG1','1KG:HG2','SGDP:S_A.DG'])
        self.assertNotIn(('SGDP:S_A.DG','SGDP:S_B.DG'),graph['edges'])
        self.assertEqual(graph['aliasesWithoutPedigreeCoverage'],['HGDP1'])

    def test_hard_deadline_preserves_rejection_even_existing_success(self):
        # Execute the ACTUAL source main block with synthetic I/O and timeout,
        # not a copied model of parent process behavior.
        tree=ast.parse((HERE/'run-q1-qc-only.py').read_text())
        main=tree.body[-1]
        self.assertIsInstance(main,ast.If)
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory); dest=root/'qc'; dest.mkdir()
            (dest/'qc-report.json').write_text('{"complete":true}')
            matrix=root/'q1-dosage.npy'; matrix.write_bytes(b'SIMULATED')
            (root/'matrix-receipt.json').write_text('{}')
            (root/'ancestry-mixture-q1-matrix-verification-v1.json').write_text('{}')
            with patch.object(qc,'DEST',dest),patch.object(qc,'ARCHIVE',root),\
                 patch.object(qc,'verify_plan',return_value=({}, {}, [], matrix)),\
                 patch.object(qc.sys,'argv',['runner','--run-qc-only']),\
                 patch.object(qc.subprocess,'run',side_effect=subprocess.TimeoutExpired('fixture',300)):
                namespace=qc.__dict__; previous=namespace['__name__']; namespace['__name__']='__main__'
                try:
                    with self.assertRaises(subprocess.TimeoutExpired):
                        exec(compile(ast.Module(body=[main],type_ignores=[]),'actual-qc-main','exec'),namespace)
                finally: namespace['__name__']=previous
            rejection=qc.bounded_json(dest/'external-deadline.json')
            self.assertIs(rejection['complete'],False)
            self.assertTrue((dest/'qc-report.json').exists())

if __name__=='__main__': unittest.main()
