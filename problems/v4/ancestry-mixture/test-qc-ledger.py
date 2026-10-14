import hashlib
import importlib.util
import json
import pathlib
import struct
import tempfile
import unittest

spec=importlib.util.spec_from_file_location('ledger',pathlib.Path(__file__).with_name('qc-ledger.py'))
ledger=importlib.util.module_from_spec(spec); spec.loader.exec_module(ledger)
spec=importlib.util.spec_from_file_location('reader',pathlib.Path(__file__).with_name('read-qc-ledger.py'))
reader=importlib.util.module_from_spec(spec); spec.loader.exec_module(reader)

class LedgerTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(prefix='biolens-qc-fixture-',dir='D:/BioLens-Verification-Archive')
        self.addCleanup(self.temp.cleanup)
        self.path=pathlib.Path(self.temp.name)/'exclusive'
    def row(self,unknown=False):
        return dict(a='A',b='B',common=21500,hetA=0 if unknown else 400,
                    hetB=400,status='unknown' if unknown else 'assessable',
                    coefficient=None if unknown else .1)
    def writer(self,**kwargs):
        item=ledger.Ledger(self.path,['A','B'],{'fixture':True},0,**kwargs)
        self.addCleanup(item.close)
        return item
    def test_staged_then_complete_hash_count(self):
        item=self.writer(); self.assertTrue(item(self.row())); self.assertEqual(item.durable,0)
        receipt=item.finalize(1)
        self.assertEqual(receipt['durableCount'],1)
        self.assertEqual(receipt['sha256'],hashlib.sha256((self.path/'pairs.bin').read_bytes()).hexdigest())
        self.assertEqual(json.loads((self.path/'complete.json').read_text()),receipt)
    def test_interruption_has_no_footer(self):
        item=self.writer(); item(self.row()); item.close()
        self.assertFalse((self.path/'complete.json').exists())
    def test_unknown_canonical_nan(self):
        item=self.writer(); item(self.row(True)); item.finalize(1)
        raw=(self.path/'pairs.bin').read_bytes()[-24:]
        self.assertEqual(raw[-8:],ledger.NAN)
        self.assertEqual(ledger.RECORD.unpack(raw)[5],1)
    def test_incomplete_and_finite_contract(self):
        item=self.writer()
        with self.assertRaises(ValueError): item.finalize(1)
        bad=self.row(); bad['coefficient']=float('nan')
        with self.assertRaises(ValueError): item(bad)
        self.assertFalse((self.path/'complete.json').exists())
    def test_prewrite_budget_and_exclusive_path(self):
        header=json.dumps({'schema':'biolens-qc-binary/1','ids':['A','B'],
                           'config':{'fixture':True},'reservedDerivedBytes':0,'recordBytes':24},
                          sort_keys=True,separators=(',',':')).encode()
        item=self.writer(byte_limit=12+len(header)+23)
        before=(self.path/'pairs.bin').stat().st_size
        with self.assertRaises(ValueError): item(self.row())
        self.assertEqual((self.path/'pairs.bin').stat().st_size,before)
        with self.assertRaises(FileExistsError): ledger.Ledger(self.path,['A','B'],{},0)

    def test_independent_reader_and_corruption(self):
        item=self.writer(); item(self.row()); receipt=item.finalize(1)
        identity=hashlib.sha256(b'["A","B"]').hexdigest()
        self.assertEqual(reader.verify(self.path,['A','B'],{'fixture':True},identity),receipt)
        with self.assertRaises(ValueError): reader.verify(self.path,['A','B'],{},identity)
        raw=(self.path/'pairs.bin').read_bytes()
        with (self.path/'pairs.bin').open('wb') as output: output.write(raw[:-1]+bytes([raw[-1]^1]))
        with self.assertRaises(ValueError): reader.verify(self.path,['A','B'],{'fixture':True},identity)

    def test_integrated_consumer_and_reserved_cap(self):
        spec=importlib.util.spec_from_file_location('consumer',pathlib.Path(__file__).with_name('streaming-qc.py'))
        consumer=importlib.util.module_from_spec(spec); spec.loader.exec_module(consumer)
        samples={name:{'called':22000,'hets':400} for name in ('A','B')}
        item=ledger.Ledger(self.path,['A','B'],consumer.protocol.PROPOSED,1024)
        self.addCleanup(item.close)
        row=self.row(); row.pop('status')
        result=consumer.consume(samples,[row],consumer.protocol.PROPOSED,item,item.finalize)
        identity=hashlib.sha256(b'["A","B"]').hexdigest()
        self.assertEqual(result['durableReceipt'],reader.verify(self.path,['A','B'],consumer.protocol.PROPOSED,identity))
        with self.assertRaises(ValueError):
            ledger.Ledger(pathlib.Path(self.temp.name)/'overbudget',['A','B'],{},ledger.LIMIT)

    def test_escape_and_incomplete_footer(self):
        with self.assertRaises(ValueError): ledger.Ledger('D:/outside-qc',['A','B'],{},0)
        item=self.writer(); item(self.row()); item.close()
        with self.assertRaises(FileNotFoundError): reader.verify(self.path,['A','B'],{'fixture':True},hashlib.sha256(b'["A","B"]').hexdigest())

    def test_status_threshold_and_rehashed_contradiction(self):
        item=self.writer()
        bad=self.row(); bad['common']=21392
        with self.assertRaises(ValueError): item(bad)
        bad=self.row(True); bad['hetA']=400
        with self.assertRaises(ValueError): item(bad)
        good=self.row(); good['common']=21393
        item(good); item.finalize(1)
        raw=bytearray((self.path/'pairs.bin').read_bytes())
        raw[-10:-8]=struct.pack('<H',1)  # status unknown, reserved zero
        raw[-8:]=ledger.NAN
        with (self.path/'pairs.bin').open('wb') as output: output.write(raw)
        footer=json.loads((self.path/'complete.json').read_text()); footer['sha256']=hashlib.sha256(raw).hexdigest()
        with (self.path/'complete.json').open('w') as output: output.write(json.dumps(footer,sort_keys=True,separators=(',',':')))
        with self.assertRaises(ValueError): reader.verify(self.path,['A','B'],{'fixture':True},hashlib.sha256(b'["A","B"]').hexdigest())

if __name__=='__main__': unittest.main()
