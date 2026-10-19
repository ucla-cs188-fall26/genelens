"""Synthetic bytes only; no retained capture/worker imports or actual joins."""
import gzip
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest
from unittest import mock

spec = importlib.util.spec_from_file_location('gzip_resource_loader', Path(__file__).with_name('standard-json-resource-v2.py'))
loader = importlib.util.module_from_spec(spec);spec.loader.exec_module(loader)
m = loader.canonical_resource_module()


def pin(raw):
    return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}


class GzipResourceTests(unittest.TestCase):
    def codec(self, **options):
        return m.create_resource_codec(m.LogicalBufferBudget(m.PROFILE, **options))

    def test_nonempty_empty_exact_immutable_and_same_canonical_json_budget(self):
        for raw in [b'', b'{"SIMULATED":true}', b'A'*150000]:
            stored = gzip.compress(raw, mtime=0);codec = self.codec()
            decoded = codec.decode_single_gzip(stored, pin(stored), pin(raw))
            self.assertIs(type(decoded), bytes);self.assertEqual(decoded, raw)
            self.assertGreaterEqual(codec.budget.used, len(stored)+3*len(raw)+128)
            if raw.startswith(b'{'):
                before = codec.budget.used;codec.precharge_decode(decoded)
                self.assertEqual(codec.budget.used, before+2*len(decoded))
                self.assertEqual(json.loads(decoded), {'SIMULATED': True})
            self.assertIs(type(codec), m.ResourceCodec)

    def test_integrity_failures_poison_without_refund(self):
        raw = b'SIMULATED'*500;stored = gzip.compress(raw, mtime=0)
        corrupt = bytearray(stored);corrupt[-8] ^= 1
        for candidate in [stored[:-1], stored+b'x', stored+stored, bytes(corrupt)]:
            codec = self.codec()
            with self.subTest(length=len(candidate)), self.assertRaises((ValueError,m.zlib.error)):
                codec.decode_single_gzip(candidate, pin(candidate), pin(raw))
            self.assertTrue(codec.budget.failed);self.assertGreater(codec.budget.used, 0)
            with self.assertRaises(ValueError): codec.budget.reserve(0)
        for stored_pin, decoded_pin in [(pin(b'wrong'),pin(raw)),(pin(stored),pin(raw+b'x')),(pin(stored),{'bytes':len(raw),'sha256':'0'*64})]:
            codec = self.codec()
            with self.assertRaises(ValueError): codec.decode_single_gzip(stored,stored_pin,decoded_pin)
            self.assertTrue(codec.budget.failed)

    def test_bomb_malformed_pins_types_and_lower_limits(self):
        raw = b'A'*200000;stored = gzip.compress(raw,mtime=0)
        for decoded_pin in [pin(b'A'), {'bytes':True,'sha256':'a'*64}, {'bytes':m.INPUT_LIMIT+1,'sha256':'a'*64}, {'bytes':1,'sha256':'bad'}]:
            codec=self.codec()
            with self.assertRaises(ValueError): codec.decode_single_gzip(stored,pin(stored),decoded_pin)
            self.assertTrue(codec.budget.failed)
        codec=self.codec()
        with self.assertRaises(ValueError): codec.decode_single_gzip(bytearray(stored),pin(stored),pin(raw))
        self.assertTrue(codec.budget.failed)
        for options in [{'limit':len(stored)}, {'secondary_limit':0}]:
            codec=self.codec(**options)
            with self.assertRaises(ValueError): codec.decode_single_gzip(stored,pin(stored),pin(raw))
            self.assertTrue(codec.budget.failed)
        with self.assertRaises(ValueError): m.ResourceCodec(object())

    def test_each_zlib_call_has_precharged_output_and_both_input_tail_bounds(self):
        raw=b'A'*180000;stored=gzip.compress(raw,mtime=0);codec=self.codec();reservations=[]
        reserve=codec.budget.reserve
        def tracked(count, *, secondary=False):
            reserve(count,secondary=secondary);reservations.append((count,secondary))
        codec.budget.reserve=tracked
        factory=m.zlib.decompressobj;calls=[]
        class CheckedDecoder:
            def __init__(self): self.actual=factory(16+m.zlib.MAX_WBITS)
            def decompress(self,pending,allowance):
                self_outer.assertEqual(reservations[-1],(allowance+2*len(pending),True))
                self_outer.assertGreater(allowance,0);self_outer.assertLessEqual(allowance,65536)
                calls.append(len(pending));return self.actual.decompress(pending,allowance)
            def __getattr__(self,name): return getattr(self.actual,name)
        self_outer=self
        with mock.patch.object(m.zlib,'decompressobj',lambda _:CheckedDecoder()):
            self.assertEqual(codec.decode_single_gzip(stored,pin(stored),pin(raw)),raw)
        self.assertGreater(len(calls),1)

    def test_final_immutable_copy_is_reserved_before_conversion(self):
        raw=b'SIMULATED'*1000;stored=gzip.compress(raw,mtime=0);reference=self.codec()
        reference.decode_single_gzip(stored,pin(stored),pin(raw))
        codec=self.codec(limit=reference.budget.used-1)
        with mock.patch.object(m,'_immutable_gzip_bytes',side_effect=AssertionError('copy not permitted')) as freeze:
            with self.assertRaises(ValueError): codec.decode_single_gzip(stored,pin(stored),pin(raw))
            freeze.assert_not_called()
        self.assertTrue(codec.budget.failed)

    def test_no_progress_rejected_but_consumed_chunk_waiting_for_future_input_allowed(self):
        codec=self.codec();stored=b'FAKE';raw=b'x'
        class Stuck:
            eof=False;unused_data=b''
            def decompress(self,pending,allowance): self.unconsumed_tail=pending;return b''
        with mock.patch.object(m.zlib,'decompressobj',lambda _:Stuck()):
            with self.assertRaisesRegex(ValueError,'no progress'): codec.decode_single_gzip(stored,pin(stored),pin(raw))
        self.assertTrue(codec.budget.failed)
        # Deliberately injected branch fixture, NOT gzip/CRC proof.
        codec=self.codec();stored=b'X'*65537
        class FutureInput:
            eof=False;unused_data=b'';unconsumed_tail=b'';calls=0
            def decompress(self,pending,allowance):
                self.calls+=1
                if self.calls==1:return b''
                self.eof=True;return raw
        decoder=FutureInput()
        with mock.patch.object(m.zlib,'decompressobj',lambda _:decoder):
            self.assertEqual(codec.decode_single_gzip(stored,pin(stored),pin(raw)),raw)
        self.assertEqual(decoder.calls,2)


if __name__ == '__main__': unittest.main()
