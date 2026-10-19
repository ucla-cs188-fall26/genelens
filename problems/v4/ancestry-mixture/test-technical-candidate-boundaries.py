import gzip
import hashlib
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('boundaries', Path(__file__).with_name('technical-candidate-boundaries.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def pin(raw):
    return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}


class BoundaryTests(unittest.TestCase):
    def test_exact_roundtrip_and_cumulative_accounting(self):
        raw = b'SIMULATED technical metadata\n'*5000
        stored = gzip.compress(raw, mtime=0)
        budget = m.RequestedByteBudget()
        decoded = m.decode_single_gzip(stored, pin(stored), pin(raw), budget)
        self.assertEqual(decoded, raw)
        self.assertIsInstance(decoded, bytearray)
        self.assertGreaterEqual(budget.used, len(stored)+2*len(raw))
        prior = budget.used;budget.reserve(4);self.assertEqual(budget.used, prior+4)

    def test_truncation_trailing_concatenation_crc_and_digest_fail(self):
        raw = b'SIMULATED'*1000;stored = gzip.compress(raw, mtime=0)
        corrupt = bytearray(stored);corrupt[-8] ^= 1
        for value in [stored[:-1], stored+b'x', stored+stored, bytes(corrupt)]:
            with self.subTest(length=len(value)), self.assertRaises(ValueError):
                m.decode_single_gzip(value, pin(value), pin(raw), m.RequestedByteBudget())
        with self.assertRaises(ValueError): m.decode_single_gzip(stored, pin(stored), pin(raw+b'changed'), m.RequestedByteBudget())
        with self.assertRaises(ValueError): m.decode_single_gzip(stored, pin(stored+b'changed'), pin(raw), m.RequestedByteBudget())

    def test_bomb_excess_and_exact_zero_length_member(self):
        raw = b'A'*200000;stored = gzip.compress(raw, mtime=0)
        with self.assertRaises(ValueError): m.decode_single_gzip(stored, pin(stored), pin(b'A'*3), m.RequestedByteBudget())
        empty = gzip.compress(b'', mtime=0)
        self.assertEqual(m.decode_single_gzip(empty, pin(empty), pin(b''), m.RequestedByteBudget()), b'')

    def test_allocation_allowance_charged_before_decompression(self):
        raw = b'A'*100;stored = gzip.compress(raw, mtime=0)
        budget = m.RequestedByteBudget(len(stored)+len(raw))
        with self.assertRaises(ValueError): m.decode_single_gzip(stored, pin(stored), pin(raw), budget)
        self.assertEqual(budget.used, len(stored)+len(raw))
        with self.assertRaises(ValueError): budget.reserve(1)
        self.assertEqual(budget.used, len(stored)+len(raw))

    def test_strict_bounds_and_no_refunds(self):
        for value in [True, -1, m.AGGREGATE_LIMIT+1]:
            with self.assertRaises(ValueError): m.RequestedByteBudget(value)
        budget = m.RequestedByteBudget(3);budget.reserve(3)
        for value in [True, -1, 1]:
            with self.assertRaises(ValueError): budget.reserve(value)
        stored = gzip.compress(b'x', mtime=0)
        for metadata in [{'bytes': True, 'sha256': '0'*64}, {'bytes': m.DECODED_LIMIT+1, 'sha256': '0'*64}, {'bytes': 1, 'sha256': 'bad'}]:
            with self.assertRaises(ValueError): m.decode_single_gzip(stored, pin(stored), metadata, m.RequestedByteBudget())
        broken = m.RequestedByteBudget()
        with self.assertRaises(ValueError): m.decode_single_gzip(stored, pin(b'wrong'), pin(b'x'), broken)
        self.assertEqual(broken.used, len(stored))

    def test_chunk_boundary_trailers_and_partial_progress_budget(self):
        for length in (65535, 65536, 65537):
            raw = (bytes(range(256))*257)[:length]
            stored = gzip.compress(raw, mtime=0)
            with self.subTest(length=length):
                self.assertEqual(m.decode_single_gzip(stored, pin(stored), pin(raw), m.RequestedByteBudget()), raw)
        raw = b'A'*(2*m.CHUNK)
        stored = gzip.compress(raw, mtime=0)
        allocation = len(stored)+len(raw)+m.CHUNK
        budget = m.RequestedByteBudget(allocation)
        with self.assertRaises(ValueError):
            m.decode_single_gzip(stored, pin(stored), pin(raw), budget)
        self.assertEqual(budget.used, allocation)
        with self.assertRaises(ValueError): budget.reserve(1)


if __name__ == '__main__': unittest.main()
