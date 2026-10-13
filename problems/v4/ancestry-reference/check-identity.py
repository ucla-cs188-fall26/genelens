"""Explicit bounded official-VCF fingerprint check; never trains a model."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import struct
import urllib.request


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, pathlib.Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


parsers = load("fingerprints", "fingerprint-parsers.py")
inspector = load("reference", "inspect-reference.py")
BASE = "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/release/20130502/"


def resource(chrom):
    if chrom not in ("1", "22"):
        raise ValueError("Only declared chromosome 1/22 resources supported")
    return BASE + f"ALL.chr{chrom}.phase3_shapeit2_mvncall_integrated_v5b.20130502.genotypes.vcf.gz"


def selected_markers(lines):
    chosen = []
    for chrom in ("1", "22"):
        subset = [(index, line) for index, line in enumerate(lines) if line.startswith(chrom + ':')]
        if len(subset) < 16:
            raise ValueError("Insufficient dispersed markers")
        for index in range(16):
            chosen.append(subset[index * (len(subset) - 1) // 15])
    if len(set(line for _, line in chosen)) != 32:
        raise ValueError("Dispersed marker selection is not distinct")
    return chosen


class Acquisition:
    def __init__(self):
        self.reader = parsers.RangeReader()
        self.cache = {}
        self.resources = {}
        self.evidence = []
        self.reference = None

    def length(self, url):
        if url not in self.resources:
            with urllib.request.urlopen(urllib.request.Request(url, method='HEAD'), timeout=15) as response:
                if response.geturl() != url or response.status != 200:
                    raise ValueError("Unexpected official HEAD response")
                length = int(response.headers.get('Content-Length', '0'))
                if length <= 0:
                    raise ValueError("Missing official resource size")
                self.resources[url] = length
        return self.resources[url]

    def read(self, url, start, end):
        end = min(end, self.length(url) - 1)
        if start < 0 or end < start or end-start+1 > parsers.MAX_REQUEST_BYTES:
            raise ValueError('Invalid acquisition range')
        position, result = start, bytearray()
        while position <= end:
            containing = [(right, left, data) for (source,left,right),data in self.cache.items() if source==url and left<=position<=right]
            if containing:
                right,left,data=max(containing,key=lambda item:item[0])
                last=min(right,end)
                result.extend(data[position-left:last-left+1])
                position=last+1
                continue
            following=[left for (source,left,right) in self.cache if source==url and left>position]
            # Compressed prefetch only; inflate one requested BGZF block later.
            last=min(self.length(url)-1,max(end,position+65535),min(following)-1 if following else self.length(url)-1,position+parsers.MAX_REQUEST_BYTES-1)
            data=self.reader.read(url,position,last)
            self.cache[url,position,last]=data
            self.evidence.append({'url':url,'start':position,'end':last,'sha256':hashlib.sha256(data).hexdigest()})
        return bytes(result)


def bgzf_block(acquisition, url, offset):
    header = acquisition.read(url, offset, offset + 17)
    if len(header) != 18 or header[:4] != b'\x1f\x8b\x08\x04':
        raise ValueError('Invalid BGZF seek header')
    extra = struct.unpack_from('<H', header, 10)[0]
    if not 6 <= extra <= 4096:
        raise ValueError('BGZF header exceeds bound')
    header = acquisition.read(url, offset, offset + 11 + extra)
    cursor, size = 12, None
    while cursor < len(header):
        if cursor + 4 > len(header):
            raise ValueError('Truncated BGZF subfield')
        name, count = header[cursor:cursor+2], struct.unpack_from('<H', header, cursor+2)[0]
        cursor += 4
        if cursor + count > len(header):
            raise ValueError('Truncated BGZF extra data')
        if name == b'BC':
            if count != 2 or size is not None:
                raise ValueError('Invalid BGZF size field')
            size = struct.unpack_from('<H', header, cursor)[0] + 1
        cursor += count
    if size is None or not len(header)+8 <= size <= 65536:
        raise ValueError('Invalid BGZF block size')
    return parsers.decode_bgzf(acquisition.read(url, offset, offset+size-1)), offset+size


def header_samples(acquisition, url):
    offset, carry = 0, b''
    for _ in range(32):
        block, offset = bgzf_block(acquisition, url, offset)
        carry += block
        if len(carry) > parsers.MAX_INFLATED_BYTES:
            raise ValueError('Header exceeds uncompressed budget')
        lines = carry.split(b'\n')
        carry = lines.pop()
        for line in lines:
            if line.startswith(b'#CHROM\t'):
                return line.rstrip(b'\r').decode('ascii')
            if line and not line.startswith(b'#'):
                raise ValueError('VCF records precede complete header')
    raise ValueError('Header block budget exhausted')


def virtual_chunks(index, position):
    linear = index['linear']
    interval = (position-1) >> 14
    minimum = linear[interval] if interval < len(linear) else 0
    chunks = sorted((max(start, minimum), end) for number in parsers.marker_bins(position) for start, end in index['bins'].get(number, []) if end > minimum and end > start)
    merged = []
    for start, end in chunks:
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(end, merged[-1][1]))
        else:
            merged.append((start, end))
    return merged


def marker_values(acquisition, url, index, marker):
    position = int(marker.split(':')[1])
    matches = []
    for begin, end in virtual_chunks(index, position):
        offset, carry, first = begin >> 16, b'', True
        for _ in range(128):
            if offset > end >> 16:
                break
            block, next_offset = bgzf_block(acquisition, url, offset)
            left = begin & 65535 if first else 0
            right = end & 65535 if offset == end >> 16 else len(block)
            if left > len(block) or right > len(block):
                raise ValueError('Virtual offset outside BGZF data')
            carry += block[left:right]
            if len(carry) > parsers.MAX_INFLATED_BYTES:
                raise ValueError('VCF record exceeds bound')
            lines = carry.split(b'\n')
            carry = lines.pop()
            for line in lines:
                fields = line.decode('ascii').rstrip('\r').split('\t')
                if len(fields) < 5:
                    raise ValueError('Incomplete indexed VCF record')
                if int(fields[1]) > position:
                    return matches
                if ':'.join((fields[0],fields[1],fields[3],fields[4])) == marker:
                    matches.append(parsers.parse_vcf_record(line.decode('ascii'), marker))
            first, offset = False, next_offset
        else:
            raise ValueError('Marker BGZF block budget exhausted')
        if carry:
            raise ValueError('Chunk ends in partial VCF record')
    return matches


def check(directory, acquisition):
    reference = inspector.inspect(directory)  # all pinned blobs verified first
    acquisition.reference = reference
    lines = (directory / 'GRCH37.sites').read_text().splitlines()
    panel = [line.split() for line in (directory / 'samples.panel').read_text().splitlines()[1:] if line.strip()]
    ids = [row[0] for row in panel]
    selected = selected_markers(lines)
    with inspector.gzip.open(directory / 'GRCH37.sites.bin.gz', 'rb') as stream:
        matrix = inspector.bounded_read(stream, len(lines) * 2504)
    columns, official, headers = [], [], {}
    for chrom in ('1', '22'):
        url = resource(chrom)
        header = header_samples(acquisition, url)
        sample_ids = header.split('\t')[9:]
        if len(sample_ids) != 2504 or len(set(sample_ids)) != 2504 or set(sample_ids) != set(ids):
            raise ValueError("Official VCF sample identities mismatch declared panel")
        headers[chrom] = {'samples': sample_ids, 'sha256': hashlib.sha256(header.encode()).hexdigest()}
        order = [sample_ids.index(sample) for sample in ids]
        tbi_url = url + '.tbi'
        size = acquisition.length(tbi_url)
        if size > parsers.MAX_REQUEST_BYTES:
            raise ValueError("TBI exceeds bounded request size")
        index = parsers.parse_tbi(acquisition.read(tbi_url, 0, size - 1))
        if chrom not in index:
            raise ValueError("Missing official TBI chromosome")
        for row, marker in selected:
            if not marker.startswith(chrom + ':'):
                continue
            matches = [bytes(values[index] for index in order) for values in marker_values(acquisition, url, index[chrom], marker)]
            if not matches or any(values != matches[0] for values in matches):
                raise ValueError("Missing/conflicting official marker records")
            columns.append(matrix[row * 2504:(row + 1) * 2504])
            official.append(matches[0])
    comparison = parsers.compare_fingerprints(columns, official, ids)
    verified = comparison['allRowsExactUniqueOrdered'] and len(columns) == 32
    comparison['identityUnverified'] = not verified
    comparison['reason'] = 'Independent official header/sample-ID and 32 dispersed exact-marker acquisition checked; identity proof is fingerprint-scoped, not whole-matrix equivalence.' if verified else 'Independent fingerprints do not establish exact unique ordered identities for all rows.'
    return {'schema': 'biolens-reference-fingerprint-check/1', 'identityUnverified': not verified, 'identityScope': 'Exact unique ordered row fingerprints at 32 dispersed GRCh37 chromosome 1/22 markers; not whole-matrix call equivalence', 'validatedModel': False, 'reference': reference, 'markers': [marker for _, marker in selected], 'headers': headers, 'ranges': acquisition.evidence, 'validators': acquisition.reader.validators, 'comparison': comparison, 'interpretation': 'Reference identity evidence only; no ancestry classification or percentages.'}


def rejected_report(error, acquisition):
    return {'schema': 'biolens-reference-fingerprint-check/1', 'identityUnverified': True, 'validatedModel': False, 'error': str(error), 'reference': acquisition.reference, 'ranges': acquisition.evidence, 'validators': acquisition.reader.validators, 'resources': acquisition.resources, 'budget': {'requests': acquisition.reader.requests, 'downloadedBytes': acquisition.reader.bytes, 'maximumRequests': parsers.MAX_REQUESTS, 'maximumBytes': parsers.MAX_TOTAL_BYTES}, 'interpretation': 'Rejected incomplete identity check; partial acquisition evidence is retained, not acceptance.'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=pathlib.Path)
    parser.add_argument('--acquire-official-fingerprints', action='store_true', required=True)
    args = parser.parse_args()
    acquisition = Acquisition()
    try:
        report = check(args.directory.resolve(), acquisition)
    except Exception as error:
        report = rejected_report(error, acquisition)
        print(json.dumps(report, indent=2))
        raise SystemExit(1)
    print(json.dumps(report, indent=2))
