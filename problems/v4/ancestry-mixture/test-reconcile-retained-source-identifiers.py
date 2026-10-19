"""Pure synthetic metadata fixtures only; no author executions."""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch
from types import SimpleNamespace

spec=importlib.util.spec_from_file_location('reconcile',Path(__file__).with_name('reconcile-retained-source-identifiers.py'))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def row(identity, candidate=False):
    return {'sourceSampleId':identity,'project':'HGDP' if candidate else '1000Genomes',
            'population':'Pima' if candidate else 'GBR','geneticRegion':'AMR' if candidate else 'EUR',
            'highQuality':False,'related':True,'relatedSamples':[],
            'technicalMetadata':{'source':'sanger','library_type':'PCR'},'metadataLine':2}


def fixture():
    rows=[row('HGDP1',True),row('NA1')]
    return (['HGDP1','NA1'], rows, [dict(rows[0])], [['NA1','GBR','EUR','male']],
            ['S_Pima-1.DG'], [{'SGDP_ID':'S_Pima-1','Embargo':'FullyPublic',
            m.PERMISSION:'X','Population_ID':'Pima','Region':'America','Illumina_ID':'HGDP1','Sample_ID':'opaque',
            'Sample_ID(Aliases)':'HGDP1;unknown'}])


def run(args):
    return m.reconcile(*args,expected=(2,1,1,1))


class ReconciliationTests(unittest.TestCase):
    def test_exact_concordance_flags_all_candidates_not_filtered(self):
        result=run(fixture())
        self.assertTrue(result['headerMetadataConcordant'])
        self.assertEqual(result['allCandidateIds'],['HGDP1'])
        self.assertFalse(result['inventory'][0]['metadata']['highQuality'])
        self.assertTrue(result['inventory'][0]['metadata']['related'])
        self.assertFalse(result['canonicalDonorsChosen'])
        self.assertFalse(result['relatednessClosureProved'])

    def test_shuffled_metadata_stable_header_order(self):
        args=list(fixture())
        first=run(args)
        args[1]=list(reversed(args[1]))
        self.assertEqual(first['inventory'],run(args)['inventory'])

    def test_missing_extra_metadata_not_dropped(self):
        args=list(fixture())
        args[0]=['HGDP1','absent']
        result=run(args)
        self.assertFalse(result['headerMetadataConcordant'])
        self.assertEqual(result['headerOnlyIds'],['absent'])
        self.assertEqual(result['metadataOnlyRows'][0]['sourceSampleId'],'NA1')

    def test_duplicate_and_historical_conflict_rejected(self):
        args=list(fixture())
        args[0]=['HGDP1','HGDP1']
        with self.assertRaises(ValueError): run(args)
        args=list(fixture())
        args[1][0]['project']='conflicting'
        with self.assertRaises(ValueError): run(args)

    def test_opaque_alias_and_technical_categories_never_inferred_edges(self):
        result=run(fixture())
        self.assertEqual(len(result['literalAliasCandidates']),1)
        self.assertEqual(result['literalAliasCandidates'][0]['field'],'Illumina_ID')
        self.assertFalse(result['technicalCategoriesUsedAsEdges'])
        self.assertEqual(result['opaqueSgdpMetadataRows'][0]['Sample_ID(Aliases)'],'HGDP1;unknown')

    def test_alias_collision_kept_not_merged(self):
        args=list(fixture())
        args[4].append('S_Pima-2.DG')
        args[5].append(dict(args[5][0],SGDP_ID='S_Pima-2'))
        result=m.reconcile(*args,expected=(2,1,1,2))
        self.assertTrue(result['aliasCollisions'])
        self.assertFalse(result['canonicalDonorsChosen'])

    def test_only_individually_anchored_public_literal_dotdg_pair(self):
        for identity in ('S_Pima-1','s_pima-1.DG','S_Pima-1.DG.extra'):
            args=list(fixture())
            args[4]=[identity]
            with self.assertRaises(ValueError): run(args)
        args=list(fixture())
        args[5][0]['Embargo']='SignedLetterNoDelay'
        with self.assertRaises(ValueError): run(args)

    def test_json_depth_cap(self):
        with self.assertRaises(ValueError): m.bounded_json('['*66+'0'+']'*66)

    def test_duplicate_json_keys_rejected_at_any_depth(self):
        for raw in ('{"x":1,"x":2}', '{"outer":{"related":false,"related":true}}'):
            with self.assertRaisesRegex(ValueError,'Duplicate JSON'):
                m.bounded_json(raw)

    def test_requested_read_reserved_before_open_and_combined(self):
        class FakePath:
            parents=()
            def __init__(self,size): self.size=size
            def lstat(self): return SimpleNamespace(st_size=self.size)
        first,second=FakePath(m.LIMIT//2),FakePath(m.LIMIT//2)
        with patch.object(m.I.P,'read_pinned',return_value=b'a') as read:
            # First succeeds; second reservation exceeds the shared total.
            first.size=1
            second.size=m.LIMIT-2
            with self.assertRaisesRegex(ValueError,'before open'):
                m.read_inputs({'first':(first,m.digest(b'a')),'second':(second,'unused')})
            read.assert_called_once_with(first,1)
        huge=FakePath(m.LIMIT)
        with patch.object(m.I.P,'read_pinned') as read:
            with self.assertRaisesRegex(ValueError,'before open'):
                m.read_inputs({'huge':(huge,'unused')})
            read.assert_not_called()

    def test_changed_or_short_read_and_reparse_failure(self):
        class FakePath:
            parents=('fake-ancestor',)
            def lstat(self): return SimpleNamespace(st_size=2)
        for raw in (b'x',b'zz'):
            with patch.object(m.I.P.R,'safe_directory'), patch.object(m.I.P,'read_pinned',return_value=raw):
                with self.assertRaisesRegex(ValueError,'Pinned source'):
                    m.read_inputs({'input':(FakePath(),m.digest(b'aa'))})
        with patch.object(m.I.P.R,'safe_directory',side_effect=ValueError('reparse')), patch.object(m.I.P,'read_pinned') as read:
            with self.assertRaisesRegex(ValueError,'reparse'):
                m.read_inputs({'input':(FakePath(),'unused')})
            read.assert_not_called()

    def test_inflate_cap_and_identity_mismatch(self):
        def capped(raw,limit):
            self.assertEqual(limit,16*1024*1024)
            raise ValueError('BGZF inflated byte cap.')
        with patch.object(m.I,'bgzf',side_effect=capped):
            with self.assertRaisesRegex(ValueError,'cap'):
                m.inflate_metadata(b'synthetic')
        with patch.object(m.I,'bgzf',return_value=(b'wrong',{})):
            with self.assertRaisesRegex(ValueError,'identity'):
                m.inflate_metadata(b'synthetic')

    def test_output_cap_does_not_drop_rows(self):
        value={'inventory':['x'*(4*1024*1024)]}
        with self.assertRaisesRegex(ValueError,'Output4MiB'):
            m.encode_result(value)
        self.assertEqual(len(value['inventory']),1)
        self.assertEqual(len(value['inventory'][0]),4*1024*1024)

    def test_supervisor_same_fakehandle_timeout_kill_wait(self):
        events=[]
        class Handle:
            def wait(self,timeout=None):
                events.append(('wait',timeout))
                if timeout is not None: raise m.subprocess.TimeoutExpired('fake',timeout)
                return -9
            def kill(self): events.append(('kill',))
        with patch.object(m.subprocess,'Popen',return_value=Handle()) as launch:
            self.assertEqual(m.supervise(),124)
        launch.assert_called_once()
        self.assertEqual(events,[('wait',30),('kill',),('wait',None)])


if __name__=='__main__': unittest.main()
