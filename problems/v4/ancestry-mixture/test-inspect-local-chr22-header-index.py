"""Synthetic fixtures only; author did not execute tests or decode retained input."""
import importlib.util
from pathlib import Path
import struct
import unittest
from unittest.mock import patch
import zlib

spec = importlib.util.spec_from_file_location('inspect_local', Path(__file__).with_name('inspect-local-chr22-header-index.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def block(raw):
    encoder = zlib.compressobj(wbits=-15)
    compressed = encoder.compress(raw)+encoder.flush()
    size = 18+len(compressed)+8
    return (b'\x1f\x8b\x08\x04'+b'\0'*4+b'\0\xff\x06\0BC\x02\0'+struct.pack('<H', size-1)
            +compressed+struct.pack('<II', zlib.crc32(raw), len(raw)))


def tbi(name=b'chr22', number=37450, pairs=None):
    pairs = [(0, 65536), (2**63, 1)] if pairs is None else pairs
    names = name+b'\0'
    return (b'TBI\x01'+struct.pack('<8i', 1, 2, 1, 2, 0, 35, 0, len(names))+names
            +struct.pack('<iIi', 1, number, len(pairs))
            +b''.join(struct.pack('<2Q', *pair) for pair in pairs)+struct.pack('<iQ', 1, 0))


class InspectorTests(unittest.TestCase):
    def test_complete_bgzf_index_crc_and_eof(self):
        raw = b'example'
        decoded, result = m.bgzf(block(raw)+m.EOF_BLOCK)
        self.assertEqual(decoded, raw)
        self.assertTrue(result['canonicalEof'])
        self.assertEqual(result['members'], 2)

    def test_incomplete_prefix_explicit_not_silently_complete(self):
        for tail in (b'\x1f', block(b'tail')[:-2]):
            decoded, result = m.bgzf(block(b'head')+tail, prefix=True)
            self.assertEqual(decoded, b'head')
            self.assertEqual(result['incompleteTailBytes'], len(tail))
            with self.assertRaises(ValueError):
                m.bgzf(block(b'head')+tail)

    def test_crc_isize_flags_caps_and_no_trailing_after_eof(self):
        good = block(b'data')
        bad_crc = bytearray(good)
        bad_crc[-8] ^= 1
        bad_size = bytearray(good)
        bad_size[-4:] = struct.pack('<I', 65537)
        flags = bytearray(good)
        flags[3] = 12
        for raw in (bytes(bad_crc), bytes(bad_size), bytes(flags), good+m.EOF_BLOCK+b'x'):
            with self.assertRaises(ValueError):
                m.bgzf(raw)
        with self.assertRaises(ValueError):
            m.bgzf(good+m.EOF_BLOCK, limit=3)
        with self.assertRaises(ValueError):
            m.bgzf(good*1025, prefix=True)

    def test_deflate_bomb_exceeding_declared_isize_fails(self):
        raw = bytearray(block(b'x'*65537))
        raw[-4:] = struct.pack('<I', 1)
        with self.assertRaisesRegex(ValueError, 'oversized'):
            m.bgzf(bytes(raw)+m.EOF_BLOCK)

    def test_pseudobin_counts_not_offsets_or_ordered_pair(self):
        result = m.tbi(tbi())
        self.assertEqual(result['references'][0]['pseudoCounts'], {'mapped': 2**63, 'unmapped': 1})
        with self.assertRaisesRegex(ValueError, 'Pseudo-bin'):
            m.tbi(tbi(pairs=[(0, 1)]))

    def test_ordinary_offsets_bounds_order_counts_names_exhaustion(self):
        for raw in (tbi(name=b'22'), tbi(number=1, pairs=[(2, 1)]),
                    tbi(number=1, pairs=[((m.FILE_SIZE+1)<<16, (m.FILE_SIZE+1)<<16)]),
                    tbi()[:-1], tbi()+b'junk', tbi(number=37449)):
            with self.assertRaises(ValueError):
                m.tbi(raw)
        oversized = bytearray(tbi())
        oversized[4:8] = struct.pack('<i', 101)
        with self.assertRaisesRegex(ValueError, 'count'):
            m.tbi(bytes(oversized))

    def test_header_complete_required_and_variant_bytes_never_decoded(self):
        columns = b'#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tsampleA\n'
        result = m.vcf_header(b'##fileformat=VCFv4.2\n'+columns+b'\xff\x00invalid variant text')
        self.assertTrue(result['complete'])
        self.assertEqual(result['sourceSampleIds'], ['sampleA'])
        self.assertFalse(result['variantRecordsParsed'])
        incomplete = m.vcf_header(b'##fileformat=VCFv4.2\n'+columns[:-1])
        self.assertFalse(incomplete['complete'])
        self.assertIsNone(incomplete['sourceSampleIds'])
        with self.assertRaisesRegex(ValueError, 'Nonheader'):
            m.vcf_header(b'chr22\t1\tvariant\n')

    def test_duplicate_samples_and_header_limits(self):
        columns = b'#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\ta\ta\n'
        with self.assertRaises(ValueError):
            m.vcf_header(columns)
        with self.assertRaises(ValueError):
            m.vcf_header(b'##line\n'*10001)

    def test_exact_supervisor_fake_handle(self):
        events = []
        class Handle:
            def wait(self, timeout=None):
                events.append(('wait', timeout))
                if timeout is not None:
                    raise m.subprocess.TimeoutExpired('fake', timeout)
                return -9
            def kill(self):
                events.append(('kill',))
        with patch.object(m.subprocess, 'Popen', return_value=Handle()) as launch:
            self.assertEqual(m.supervise(), 124)
        launch.assert_called_once()
        self.assertEqual(events, [('wait', 30), ('kill',), ('wait', None)])


if __name__ == '__main__':
    unittest.main()
