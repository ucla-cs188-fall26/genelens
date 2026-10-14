import copy
import importlib.util
import pathlib
import unittest

spec=importlib.util.spec_from_file_location('stream',pathlib.Path(__file__).with_name('streaming-qc.py'))
stream=importlib.util.module_from_spec(spec); spec.loader.exec_module(stream)
def final(count): return {'complete':True,'durableCount':count}


class StreamingTests(unittest.TestCase):
    def samples(self):
        return {name:{'called':22000,'hets':400} for name in ('A','B','C')}
    def rows(self):
        return [dict(a=a,b=b,common=21500,hetA=400,hetB=400,coefficient=0.0)
                for a,b in stream.canonical_pairs(['A','B','C'])]
    def run_qc(self,rows=None,**kwargs):
        return stream.consume(self.samples(),iter(self.rows() if rows is None else rows),
                              stream.protocol.PROPOSED,lambda row:True,final,**kwargs)
    def test_related_bridge_through_excluded_vertex(self):
        rows=self.rows(); rows[0]['hetA']=0; rows[0]['coefficient']=None
        result=self.run_qc(rows,known_edges=[('A','B'),('B','C')])
        self.assertEqual(result['retained'],['A','C'])
        self.assertEqual(result['allSourceComponents'],[['A','B','C']])
        self.assertEqual(result['unknownPairs'],1)
    def test_complete_canonical_ledger(self):
        rows=self.rows()
        for malformed in (rows[:-1],rows+[rows[-1]],rows[::-1]):
            with self.assertRaises(ValueError): self.run_qc(malformed)
    def test_exact_count_boundary(self):
        rows=self.rows(); rows[0]['common']=21392
        rows[0]['coefficient']=None
        result=self.run_qc(rows)
        self.assertEqual(result['unknownPairs'],1)
        rows[0]['common']=21393; rows[0]['coefficient']=0.0
        self.assertEqual(self.run_qc(rows)['unknownPairs'],0)
    def test_resource_and_write_fail_closed(self):
        with self.assertRaises(ValueError): self.run_qc(max_samples=2)
        ticks=iter([0,301])
        with self.assertRaises(ValueError): self.run_qc(clock=lambda:next(ticks))
        with self.assertRaises(ValueError):
            stream.consume(self.samples(),self.rows(),stream.protocol.PROPOSED,lambda row:False,final)
    def test_unknown_is_not_zero_coefficient(self):
        rows=self.rows(); rows[0]['hetA']=0
        with self.assertRaises(ValueError): self.run_qc(rows)

    def test_false_final_receipt_is_not_acceptance(self):
        with self.assertRaises(ValueError):
            stream.consume(self.samples(),self.rows(),stream.protocol.PROPOSED,
                           lambda row:True,lambda count:{'complete':False,'durableCount':count})

    def test_caller_cannot_expand_hard_budgets_or_use_boolean(self):
        for kwargs in ({'max_samples':2783},{'max_samples':True},
                       {'edge_limit':100001},{'edge_limit':True}, {'wall_seconds':True}):
            with self.assertRaises(ValueError): self.run_qc(**kwargs)
        for samples in ({1:{'called':1,'hets':0},'A':{'called':1,'hets':0}},
                        {True:{'called':1,'hets':0}}):
            with self.assertRaises(ValueError):
                stream.consume(samples,[],stream.protocol.PROPOSED,lambda row:True,final)

    def test_late_writer_or_iterator_cannot_be_accepted(self):
        now=[0]
        def writer(row):
            now[0]=301
            return True
        with self.assertRaises(ValueError):
            stream.consume(self.samples(),self.rows(),stream.protocol.PROPOSED,
                           writer,final,clock=lambda:now[0])
        now[0]=0
        def delayed_rows():
            now[0]=301
            yield self.rows()[0]
        with self.assertRaises(ValueError):
            stream.consume(self.samples(),delayed_rows(),stream.protocol.PROPOSED,
                           lambda row:True,final,clock=lambda:now[0])


if __name__=='__main__': unittest.main()
