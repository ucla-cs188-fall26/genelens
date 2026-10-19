"""LOCAL ONLY source proposal. No network or genotype-row interpretation."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import zlib

spec = importlib.util.spec_from_file_location('range_probe', Path(__file__).with_name('probe-chr22-stored-range.py'))
P = importlib.util.module_from_spec(spec)
spec.loader.exec_module(P)
INPUT = Path('D:/BioLens-Verification-Archive/gnomad-chr22-range-pilot-v2')
OUTPUT = Path('D:/BioLens-Verification-Archive/gnomad-chr22-header-index-inspection-v1')
MANIFEST_SHA = '9a0a40c987f375cbcedb66ea035af1e9a415102f5a3019e257da20ec64969506'
INPUTS = ((65536, '54909c744a16b16e56d40bdb5dd737544c95d5d118ac120d268d6b20dfc33c45'),
          (41840, 'db6231c43135b597998d1b97985c4199ff5003e1ffb518fcca6a10f8dd0220e1'))
FILE_SIZE = 59465212964
EOF_BLOCK = bytes.fromhex('1f8b08040000000000ff0600424302001b0003000000000000000000')


def bgzf(raw, prefix=False, limit=2*1024*1024):
    offset, members, total = 0, 0, 0
    parts = []
    eof = False
    while offset < len(raw):
        if members >= 1024:
            raise ValueError('BGZF member count cap.')
        remaining = len(raw) - offset
        if remaining < 12:
            if prefix:
                break
            raise ValueError('Truncated BGZF header.')
        h = raw[offset:offset+12]
        if h[:4] != b'\x1f\x8b\x08\x04':
            raise ValueError('Require gzip DEFLATE with FEXTRA only.')
        xlen = struct.unpack_from('<H', h, 10)[0]
        if xlen < 6 or xlen > 4096:
            raise ValueError('BGZF extra-field cap/shape.')
        if remaining < 12+xlen:
            if prefix:
                break
            raise ValueError('Truncated BGZF extra fields.')
        extra = raw[offset+12:offset+12+xlen]
        cursor, bsize, fields = 0, None, 0
        while cursor < len(extra):
            if cursor+4 > len(extra) or fields >= 128:
                raise ValueError('Malformed/too many gzip extra subfields.')
            tag = extra[cursor:cursor+2]
            length = struct.unpack_from('<H', extra, cursor+2)[0]
            cursor += 4
            if cursor+length > len(extra):
                raise ValueError('Truncated gzip subfield.')
            if tag == b'BC':
                if length != 2 or bsize is not None:
                    raise ValueError('Duplicate/malformed BGZF BC.')
                bsize = struct.unpack_from('<H', extra, cursor)[0]+1
            cursor += length
            fields += 1
        if bsize is None or bsize < 12+xlen+8 or bsize > 65536:
            raise ValueError('Invalid BGZF block size.')
        if remaining < bsize:
            if prefix:
                break
            raise ValueError('Incomplete BGZF member.')
        block = raw[offset:offset+bsize]
        expected_crc, expected_size = struct.unpack_from('<II', block, len(block)-8)
        if expected_size > 65536 or expected_size > limit-total:
            raise ValueError('BGZF inflated byte cap.')
        decoder = zlib.decompressobj(-15)
        decoded = decoder.decompress(block[12+xlen:-8], min(65536, limit-total)+1)
        if len(decoded) > 65536 or len(decoded) > limit-total or not decoder.eof or decoder.unused_data or decoder.unconsumed_tail:
            raise ValueError('Invalid/oversized BGZF deflate stream.')
        if len(decoded) != expected_size or zlib.crc32(decoded) != expected_crc:
            raise ValueError('BGZF CRC32/ISIZE mismatch.')
        members += 1
        total += len(decoded)
        parts.append(decoded)
        offset += bsize
        if block == EOF_BLOCK:
            eof = True
            if offset != len(raw):
                raise ValueError('Bytes after BGZF EOF marker.')
    if not prefix and not eof:
        raise ValueError('Complete index requires canonical BGZF EOF marker.')
    return b''.join(parts), {'members': members, 'inflatedBytes': total, 'consumedStoredBytes': offset,
                            'incompleteTailBytes': len(raw)-offset, 'canonicalEof': eof}


class Cursor:
    def __init__(self, raw):
        self.raw, self.pos = raw, 0
    def take(self, count):
        if count < 0 or count > len(self.raw)-self.pos:
            raise ValueError('Truncated TBI structure.')
        value = self.raw[self.pos:self.pos+count]
        self.pos += count
        return value
    def unpack(self, fmt):
        return struct.unpack(fmt, self.take(struct.calcsize(fmt)))
    def count(self, cap):
        value, = self.unpack('<i')
        if value < 0 or value > cap:
            raise ValueError('TBI count outside cap.')
        return value


def virtual(value):
    block, within = value >> 16, value & 65535
    if block > FILE_SIZE or (block == FILE_SIZE and within != 0):
        raise ValueError('Virtual offset outside pinned VCF.')


def tbi(raw):
    c = Cursor(raw)
    if c.take(4) != b'TBI\x01':
        raise ValueError('TBI magic.')
    refs = c.count(100)
    fmt, seq, beg, end, meta, skip = c.unpack('<6i')
    if (fmt, seq, beg, end, meta, skip) != (2, 1, 2, 0, 35, 0):
        raise ValueError('Require exact VCF tabix coordinate configuration.')
    names_size = c.count(65536)
    names_raw = c.take(names_size)
    if not names_raw.endswith(b'\0'):
        raise ValueError('TBI names require final NUL.')
    names = names_raw[:-1].decode('utf-8', errors='strict').split('\0')
    if len(names) != refs or len(set(names)) != refs or any(not n for n in names) or 'chr22' not in names:
        raise ValueError('TBI missing chr22 or duplicate/inconsistent names.')
    bins_total, chunks_total, linear_total = 0, 0, 0
    summaries = []
    for name in names:
        bins = c.count(40000)
        bins_total += bins
        if bins_total > 80000:
            raise ValueError('Combined TBI bin cap.')
        seen, pseudo = set(), None
        for _ in range(bins):
            number, = c.unpack('<I')
            count = c.count(100000)
            if number in seen or number > 37450 or number == 37449:
                raise ValueError('Duplicate/unsupported TBI bin.')
            seen.add(number)
            chunks_total += count
            if chunks_total > 100000 or count*16 > len(raw)-c.pos:
                raise ValueError('TBI chunk cap/truncation.')
            if number == 37450:
                if count != 2:
                    raise ValueError('Pseudo-bin must contain offset pair and count pair.')
                start, stop, mapped, unmapped = c.unpack('<4Q')
                virtual(start)
                virtual(stop)
                if start > stop:
                    raise ValueError('Reversed pseudo-bin offsets.')
                # SECOND pair is two counts; never virtual offsets or ordered.
                pseudo = {'mapped': mapped, 'unmapped': unmapped}
            else:
                previous = 0
                for _ in range(count):
                    start, stop = c.unpack('<2Q')
                    virtual(start)
                    virtual(stop)
                    if start > stop or start < previous:
                        raise ValueError('Reversed/unsorted ordinary chunks.')
                    previous = start
        intervals = c.count(100000)
        linear_total += intervals
        if linear_total > 100000 or intervals*8 > len(raw)-c.pos:
            raise ValueError('TBI linear count cap/truncation.')
        for _ in range(intervals):
            value, = c.unpack('<Q')
            virtual(value)
        summaries.append({'name': name, 'bins': bins, 'linearIntervals': intervals, 'pseudoCounts': pseudo})
    tail = len(raw)-c.pos
    no_coordinate = c.unpack('<Q')[0] if tail == 8 else None
    if len(raw) != c.pos:
        raise ValueError('Unexpected TBI trailing bytes.')
    return {'references': summaries, 'bins': bins_total, 'chunkPairsIncludingPseudo': chunks_total,
            'linearEntries': linear_total, 'noCoordinateCount': no_coordinate}


def vcf_header(raw):
    # Stop before variant bytes are decoded as text or split into record fields.
    offset, lines = 0, 0
    metadata = []
    while offset < len(raw):
        if offset >= 2*1024*1024 or lines >= 10000:
            raise ValueError('VCF header byte/line cap.')
        if raw[offset:offset+1] != b'#':
            raise ValueError('Nonheader before complete #CHROM.')
        newline = raw.find(b'\n', offset)
        if newline < 0:
            break
        if newline+1 > 2*1024*1024:
            raise ValueError('VCF header byte cap.')
        line = raw[offset:newline].rstrip(b'\r').decode('utf-8', errors='strict')
        offset, lines = newline+1, lines+1
        if line.startswith('##'):
            metadata.append(line)
            continue
        fields = line.split('\t')
        if fields[:9] != ['#CHROM', 'POS', 'ID', 'REF', 'ALT', 'QUAL', 'FILTER', 'INFO', 'FORMAT']:
            raise ValueError('Malformed VCF #CHROM columns.')
        samples = fields[9:]
        if len(samples) > 10000 or len(set(samples)) != len(samples) or any(not s for s in samples):
            raise ValueError('Invalid/duplicate/capped VCF sample names.')
        return {'complete': True, 'headerBytes': offset, 'headerLines': lines, 'metadata': metadata,
                'sourceSampleIds': samples, 'donorIdentitiesVerified': False, 'variantRecordsParsed': False}
    return {'complete': False, 'headerBytes': offset, 'headerLines': lines,
            'sourceSampleIds': None, 'donorIdentitiesVerified': False, 'variantRecordsParsed': False}


def worker():
    if os.name != 'nt':
        raise ValueError('Windows fixed capture only.')
    for directory in (Path('D:/'), OUTPUT.parent, INPUT):
        P.R.safe_directory(directory)
    manifest_raw = P.read_pinned(INPUT / 'manifest.json', 32768)
    if P.sha(manifest_raw) != MANIFEST_SHA:
        raise ValueError('Input manifest raw pin changed.')
    manifest = json.loads(manifest_raw)
    raws = []
    for index, (size, digest) in enumerate(INPUTS):
        raw = P.read_pinned(INPUT / f'stored-range-{index}.bin', size)
        if len(raw) != size or P.sha(raw) != digest or manifest['ranges'][index]['sha256'] != digest:
            raise ValueError('Input stored-body pin changed.')
        raws.append(raw)
    OUTPUT.mkdir(exist_ok=False)
    P.R.safe_directory(OUTPUT)
    P.R.write_new(OUTPUT / 'failure-or-incomplete.json', P.R.json_bytes({'status': 'incomplete'}))
    try:
        vcf, vcf_blocks = bgzf(raws[0], prefix=True)
        index, index_blocks = bgzf(raws[1])
        result = {'vcfBlocks': vcf_blocks, 'indexBlocks': index_blocks, 'vcfHeader': vcf_header(vcf),
                  'tbi': tbi(index), 'inputManifestSha256': MANIFEST_SHA,
                  'networkRequests': 0, 'genotypeRecordsParsed': False, 'sealApproved': False, 'fitApproved': False}
        output = P.R.json_bytes(result)
        if len(output) > 2*1024*1024:
            raise ValueError('Output cap.')
        P.R.write_new(OUTPUT / 'inspection.json', output)
        P.R.write_new(OUTPUT / 'completed.json', P.R.json_bytes({'status': 'complete', 'scientificAcceptance': False}))
    except Exception as error:
        P.R.write_new(OUTPUT / 'failed.json', P.R.json_bytes({'status': 'failed', 'error': str(error)}))
        raise


def supervise():
    child = subprocess.Popen([sys.executable, '-I', '-S', '-B', str(Path(__file__).resolve()), '--worker'],
        stdin=subprocess.DEVNULL, env={**os.environ, 'BIOLENS_LOCAL_CHR22_SUPERVISED': '1'},
        creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    try:
        return child.wait(timeout=30)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait()
        return 124


if __name__ == '__main__':
    if sys.argv[1:] == ['--worker'] and os.environ.get('BIOLENS_LOCAL_CHR22_SUPERVISED') == '1':
        worker()
    elif sys.argv[1:] == ['--inspect-local-only']:
        raise SystemExit(supervise())
    else:
        raise SystemExit('Explicit supervised --inspect-local-only required; source is not GO.')
