"""Future focused parser tests; no network or reference acquisition."""
import importlib.util
import pathlib
import unittest
import struct
import zlib
import io
from unittest.mock import patch
spec = importlib.util.spec_from_file_location("fingerprints", pathlib.Path(__file__).with_name("fingerprint-parsers.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
orchestration_spec = importlib.util.spec_from_file_location("orchestration", pathlib.Path(__file__).with_name("check-identity.py"))
orchestration = importlib.util.module_from_spec(orchestration_spec)
orchestration_spec.loader.exec_module(orchestration)


class Parsers(unittest.TestCase):
    def test_availability_only_replacement_does_not_read_expected_genotypes(self):
        sites=[f'1:{100+row}:A:G' for row in range(12)]
        seen=[]
        def lookup(key):
            seen.append(key)
            if key==sites[5]:return None,{'samePositionAlleles':[],'firstPosition':104,'lastPosition':106}
            return bytes([1]*2504),{'samePositionAlleles':[{'reference':'A','alternate':'G'}]}
        row,values,decision=orchestration.choose_slot(sites,5,set(),lookup)
        self.assertEqual(row,4)
        self.assertEqual(seen,[sites[5],sites[4]])
        self.assertEqual(decision['candidates'][0]['exclusion'],'absent-exact-position')
        self.assertEqual(orchestration.slot_candidates(sites,5,{5}),[4,6,3,7,2])
        with self.assertRaisesRegex(ValueError,'Five availability'):
            orchestration.choose_slot(sites,5,set(),lambda key:(None,{'samePositionAlleles':[]}))
    def test_build_specific_marker_acceptance_keeps_original_row_identity(self):
        original=[f'1:{index+1}:A:G' for index in range(23770)]
        original[11955]='10:47915898:A:G';original[12016]='10:51859758:A:G'
        lifted=list(original)
        lifted[11955]=lifted[12016]='10:50099998:A:G'
        self.assertTrue(orchestration.inspector.marker_quality(original)['accepted'])
        quality=orchestration.inspector.marker_quality(lifted)
        self.assertFalse(quality['accepted'])
        self.assertEqual(quality['duplicates'],[{'marker':'10:50099998:A:G','rows':[11955,12016]}])
        self.assertEqual(orchestration.inspector.inspect.__defaults__,(('37','38'),))
        self.assertEqual(len(original),len(lifted))
    def test_rejected_report_retains_partial_provenance_and_budget(self):
        acquisition=orchestration.Acquisition()
        acquisition.reference={'upstreamCommit':'pinned', 'artifacts':{'source':{'sha256':'observed'}}}
        acquisition.evidence.append({'url':orchestration.resource('1'),'start':0,'end':65535,'sha256':'observed-range'})
        acquisition.resources[orchestration.resource('1')]=1000000
        acquisition.reader.validators[orchestration.resource('1')]=('etag','date',1000000)
        acquisition.reader.requests=3
        acquisition.reader.bytes=65536
        for message in ('Primary-source acquisition budget exceeded','Missing/conflicting official marker records'):
            report=orchestration.rejected_report(ValueError(message),acquisition)
            self.assertTrue(report['identityUnverified'])
            self.assertFalse(report['validatedModel'])
            self.assertEqual(report['ranges'],acquisition.evidence)
            self.assertEqual(report['validators'],acquisition.reader.validators)
            self.assertEqual(report['reference'],acquisition.reference)
            self.assertEqual(report['resources'],acquisition.resources)
            self.assertEqual(report['budget']['requests'],3)
            self.assertEqual(report['budget']['downloadedBytes'],65536)

    def test_production_checker_all_samples_permuted_header_and_huge_parent_chunks(self):
        ids = [f'sample-{row}' for row in range(2504)]
        lines = [f'{chrom}:{1 + marker * 16384}:A:G' for chrom in ('1', '22') for marker in range(32)]
        columns = [bytes((row >> (marker % 12)) & 1 for row in range(2504)) for marker in range(64)]
        matrix = b''.join(columns)
        header = '#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t' + '\t'.join(reversed(ids)) + '\n'
        blocks = {}
        indices = {}
        for chrom in ('1', '22'):
            url = orchestration.resource(chrom)
            blocks[url, 0] = (header.encode(), 100)
            indices[chrom] = {'bins': {0: [(100 << 16, 999999 << 16)]}, 'linear': []}
            for marker in range(32):
                offset = 100 + marker * 100
                row_index = marker + (32 if chrom == '22' else 0)
                dosage = columns[row_index]
                record = f'{chrom}\t{1+marker*16384}\t.\tA\tG\t.\tPASS\t.\tGT\t' + '\t'.join('0/1' if value else '0/0' for value in reversed(dosage)) + '\n'
                blocks[url, offset] = (record.encode(), offset+100)
                indices[chrom]['linear'].append(offset << 16)
            blocks[url, 3300] = (f'{chrom}\t99999999\t.\tA\tG\t.\tPASS\t.\tGT\n'.encode(), 3400)
        class Local:
            def __init__(self, name=''): self.name=name
            def __truediv__(self, name): return Local(name)
            def read_text(self): return '\n'.join(lines) if self.name.endswith('.sites') else 'sample pop super_pop gender\n' + '\n'.join(f'{sample} POP EUR male' for sample in ids)
        class MockAcquisition:
            evidence=[]
            completed_markers=[]
            marker_diagnostics={}
            slot_selections=[]
            reader=type('Reader', (), {'validators': {}})()
            def length(self, url): return 1
            def read(self, url, start, end): return url.encode()
        def tbi(raw):
            chrom='22' if 'chr22.' in raw.decode() else '1'
            return {chrom: indices[chrom]}
        with patch.object(orchestration.inspector, 'inspect', return_value={'pinned': True}), patch.object(orchestration.inspector.gzip, 'open', side_effect=lambda *args: io.BytesIO(matrix)), patch.object(orchestration.parsers, 'parse_tbi', side_effect=tbi), patch.object(orchestration, 'bgzf_block', side_effect=lambda acquisition,url,offset: blocks[url,offset]):
            report=orchestration.check(Local(), MockAcquisition())
            self.assertFalse(report['identityUnverified'])
            self.assertFalse(report['validatedModel'])
            self.assertEqual(len(report['comparison']['fingerprintRows']), 2504)
            with patch.object(orchestration, 'marker_values', return_value=[]):
                with self.assertRaisesRegex(ValueError, 'Five availability candidates exhausted'):
                    orchestration.check(Local(), MockAcquisition())

    def test_marker_record_carries_across_blocks_without_dropping_boundary(self):
        record = ('1\t1\t.\tA\tG\t.\tPASS\t.\tGT\t' + '\t'.join(['0/1']*2504) + '\n').encode()
        blocks={10:(record[:100],20),20:(record[100:],30)}
        index={'bins':{0:[(10<<16,30<<16)]},'linear':[10<<16]}
        with patch.object(orchestration, 'bgzf_block', side_effect=lambda acquisition,url,offset: blocks[offset]):
            # End exactly after second block; no following malformed boundary.
            index['bins'][0]=[(10<<16,(20<<16)+len(record)-100)]
            self.assertEqual(orchestration.marker_values(None,'unused',index,'1:1:A:G'), [bytes([1]*2504)])
    def test_orchestrator_dispersion_and_range_merging(self):
        lines = [f'{chrom}:{100 + index * 10000}:A:G' for chrom in ('1', '22') for index in range(64)]
        selected = orchestration.selected_markers(lines)
        self.assertEqual(len(selected), 64)
        self.assertEqual(selected[0][1], lines[0])
        self.assertEqual(selected[31][1], lines[63])
        self.assertEqual(selected[-1][1], lines[-1])
        index = {'bins': {4681: [(10 << 16, 20 << 16), (15 << 16, 25 << 16)]}, 'linear':[12<<16]}
        self.assertEqual(orchestration.virtual_chunks(index, 1), [(12<<16, 25<<16)])
        with self.assertRaises(ValueError):
            orchestration.selected_markers(lines[:5])

    def test_production_http_prefetch_respects_caps_and_decodes_only_requested_blocks(self):
        url=orchestration.resource('1')
        # 32 marker windows of 32 complete 60KB BGZF blocks; far beyond each
        # linear offset requires many block reads but not two HTTP calls each.
        blocks=[self.bgzf((f'block-{index}\n'.encode()*8000)[:60000]) for index in range(1024)]
        header=('#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t'+'\t'.join(f'sample-{row}' for row in range(2504))+'\n').encode()
        header_blocks=[self.bgzf(header[:10000]),self.bgzf(header[10000:])]
        raw=b''.join(header_blocks+blocks)
        calls=[]
        class Response:
            def __init__(self,request):
                self.url=request.full_url
                if request.get_method()=='HEAD':
                    self.status=200;self.data=b'';self.headers={'Content-Length':str(len(raw))}
                else:
                    begin,end=map(int,request.headers['Range'].split('=')[1].split('-'))
                    self.status=206;self.data=raw[begin:end+1];self.headers={'Content-Range':f'bytes {begin}-{end}/{len(raw)}','ETag':'fixed-reference','Last-Modified':'fixed-date'}
                    calls.append((begin,end))
            def geturl(self):return self.url
            def read(self,size):return self.data[:size]
            def __enter__(self):return self
            def __exit__(self,*args):pass
        with patch.object(orchestration.urllib.request,'urlopen',side_effect=lambda request,timeout:Response(request)):
            acquisition=orchestration.Acquisition()
            self.assertEqual(orchestration.header_samples(acquisition,url),header.decode().rstrip('\n'))
            offset=sum(map(len,header_blocks))
            for index,block in enumerate(blocks):
                decoded,offset=orchestration.bgzf_block(acquisition,url,offset)
                self.assertTrue(decoded.startswith(f'block-{index}\n'.encode()))
            self.assertLessEqual(acquisition.reader.requests,128)
            self.assertLessEqual(acquisition.reader.bytes,8388608)
            self.assertEqual(offset,len(raw))
            self.assertLess(len(calls),32)
            for (_,end),(begin,_) in zip(calls,calls[1:]):self.assertEqual(begin,end+1)

    @staticmethod
    def bgzf(raw):
        compressor = zlib.compressobj(wbits=-15)
        body = compressor.compress(raw) + compressor.flush()
        size = 18 + len(body) + 8
        return b'\x1f\x8b\x08\x04' + bytes(6) + struct.pack('<H', 6) + b'BC' + struct.pack('<HH', 2, size - 1) + body + struct.pack('<II', zlib.crc32(raw), len(raw))

    def test_bgzf_positive_crc_and_truncation(self):
        block = self.bgzf(b'actual record\n')
        self.assertEqual(module.decode_bgzf(block + self.bgzf(b'')), b'actual record\n')
        for bad in (block[:-1], block[:-8] + bytes(4) + block[-4:]):
            with self.assertRaises((ValueError, zlib.error)):
                module.decode_bgzf(bad)

    def test_tbi_virtual_offsets(self):
        raw = b'TBI\x01' + struct.pack('<8i', 1, 2, 1, 2, 0, 35, 0, 2) + b'1\0'
        raw += struct.pack('<iIiQQiQ', 1, 4681, 1, (123 << 16) + 4, (456 << 16) + 8, 1, 123 << 16)
        parsed = module.parse_tbi(self.bgzf(raw))
        self.assertEqual(parsed['1']['bins'][4681], [((123 << 16) + 4, (456 << 16) + 8)])
        with self.assertRaises(ValueError):
            module.parse_tbi(self.bgzf(raw[:-1]))

    def test_vcf_dosage_and_missing(self):
        row = "1\t100\t.\tA\tG\t.\tPASS\t.\tGT\t0|0\t0/1\t1|1\t./."
        self.assertEqual(module.parse_vcf_record(row, "1:100:A:G", 4), bytes([0, 1, 2, 3]))
        for bad in (row.replace("0/1", "./1"), row.replace("0/1", "2/0"), row.replace("0/1", "1")):
            with self.assertRaises(ValueError):
                module.parse_vcf_record(bad, "1:100:A:G", 4)
        alternate = '1\t100\t.\tA\tG\t.\tPASS\t.\tDP:GT\t8:0|1'
        self.assertEqual(module.parse_vcf_record(alternate, '1:100:A:G', 1), bytes([1]))
        for bad in (alternate.replace('\tG\t', '\tG,T\t'), alternate.replace('\t100\t', '\t101\t'), alternate.replace('\tA\t', '\tC\t'), alternate + '\t8:0|0', alternate.replace('DP:GT', 'DP:GQ')):
            with self.assertRaises(ValueError):
                module.parse_vcf_record(bad, '1:100:A:G', 1)

    def test_one_based_marker_bins_and_truncated_blocks(self):
        self.assertEqual(module.marker_bins(1), [0, 1, 9, 73, 585, 4681])
        with self.assertRaises(ValueError):
            module.marker_bins(0)
        with self.assertRaises(ValueError):
            module.decode_bgzf(b"\x1f\x8b")

    def test_collision_cannot_be_identity_verification(self):
        columns = [bytes(2504) for _ in range(64)]
        report = module.compare_fingerprints(columns, columns, [f"sample-{index}" for index in range(2504)])
        self.assertTrue(report["identityUnverified"])
        self.assertFalse(report["allRowsExactUniqueOrdered"])
        self.assertEqual(report["fingerprintRows"][0]["status"], "collision")

    def test_all_rows_ordered_permuted_and_mismatched(self):
        columns = [bytes((row >> bit) & 1 for row in range(2504)) for bit in range(12)] + [bytes(2504) for _ in range(52)]
        ids = [f'sample-{index}' for index in range(2504)]
        report = module.compare_fingerprints(columns, columns, ids)
        self.assertTrue(report['allRowsExactUniqueOrdered'])
        self.assertTrue(report['identityUnverified'])
        swapped = [bytes([column[1], column[0]]) + column[2:] for column in columns]
        report = module.compare_fingerprints(swapped, columns, ids)
        self.assertEqual(report['fingerprintRows'][0]['status'], 'different-row')
        changed = list(columns)
        changed[31] = bytes([2]) + changed[31][1:]
        report = module.compare_fingerprints(changed, columns, ids)
        self.assertEqual(report['fingerprintRows'][0]['status'], 'missing-match')


if __name__ == "__main__":
    unittest.main()
