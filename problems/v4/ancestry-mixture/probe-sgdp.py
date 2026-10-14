"""Opt-in public SGDP metadata/CSI/header transport probe, no variant extraction."""
import argparse
import collections
import csv
import hashlib
import importlib.util
import io
import json
import pathlib
import re
import struct
import urllib.request
import zlib

BASE = 'https://sharehost.hms.harvard.edu/genetics/reich_lab/sgdp/'
METADATA = BASE+'SGDP_metadata.279public.21signedLetter.44Fan.samples.txt'
PUBLIC = BASE+'phased_data2021/'


def complete_bgzf_prefix(data):
    offset, output = 0, bytearray()
    while offset+18 <= len(data):
        block = data[offset:]
        if block[:4] != b'\x1f\x8b\x08\x04':
            raise ValueError('Unsupported BGZF header')
        extra_length = struct.unpack_from('<H', block, 10)[0]
        if len(block) < 12+extra_length:
            break
        cursor, size = 12, None
        while cursor < 12+extra_length:
            name, length = block[cursor:cursor+2], struct.unpack_from('<H', block, cursor+2)[0]
            cursor += 4
            if cursor+length > 12+extra_length:
                raise ValueError('Truncated BGZF extra field')
            if name == b'BC' and length == 2:
                size = struct.unpack_from('<H', block, cursor)[0]+1
            cursor += length
        if size is None or size > 65536:
            raise ValueError('Missing/invalid BGZF size')
        if len(block) < size:
            break
        inflater = zlib.decompressobj(31)
        decoded = inflater.decompress(block[:size], 65537)
        if len(decoded) > 65536 or not inflater.eof or inflater.unconsumed_tail:
            raise ValueError('BGZF inflate/CRC bound failed')
        output.extend(decoded)
        if len(output) > 1048576:
            raise ValueError('Header inflation budget exceeded')
        offset += size
    return bytes(output)


def run(destination):
    if destination.exists():
        raise ValueError('Refusing probe evidence overwrite')
    destination.mkdir()
    evidence, downloaded, requests = {}, 0, 0
    def fetch(name, url, start=None, end=None):
        nonlocal downloaded, requests
        if url not in (METADATA, PUBLIC+'Readme', PUBLIC+'chr.sgdp.pub.21.bcf.csi', PUBLIC+'chr.sgdp.pub.21.bcf'):
            raise ValueError('Only declared public metadata/index/header URLs permitted')
        if requests >= 32 or downloaded >= 8388608:
            raise ValueError('Probe request/byte budget exhausted')
        requests += 1
        headers = {'Accept-Encoding': 'identity'}
        if start is not None:
            headers['Range'] = f'bytes={start}-{end}'
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=30) as response:
            if response.geturl() != url:
                raise ValueError('Unapproved redirect')
            if start is not None:
                match = re.fullmatch(r'bytes (\d+)-(\d+)/(\d+)', response.headers.get('Content-Range', ''))
                if response.status != 206 or not match or int(match[1]) != start or int(match[2]) != end:
                    raise ValueError('Source must honor exact HTTP206; no full-BCF fallback')
                maximum = end-start+1
            else:
                if response.status != 200:
                    raise ValueError('Metadata/index response must be200')
                maximum = 1048576
            raw = response.read(min(maximum, 8388608-downloaded)+1)
            downloaded += len(raw)
            if len(raw) > maximum or downloaded > 8388608:
                raise ValueError('Acquisition budget exceeded')
            evidence[name] = {'url': url, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
                              'status': response.status, 'contentRange': response.headers.get('Content-Range'),
                              'etag': response.headers.get('ETag'), 'lastModified': response.headers.get('Last-Modified')}
            with (destination/name).open('xb') as stream:
                stream.write(raw)
            return raw
    report = {'schema': 'biolens-sgdp-public-header-probe/1', 'genotypesExtracted': False,
              'validatedReference': False, 'restrictedSamplesUsed': False}
    try:
        metadata_raw = fetch('metadata.txt', METADATA)
        readme = fetch('Readme.txt', PUBLIC+'Readme').decode()
        # Source has non-UTF8 contributor-name bytes. Preserve byte identity;
        # Latin1 is a reversible transport decode, NOT claimed publisher encoding.
        metadata = list(csv.DictReader(io.StringIO(metadata_raw.decode('latin1')), delimiter='\t'))
        report['metadataTransportDecode'] = 'Reversible Latin1; publisher encoding unverified; authorization/identity fields must be ASCII'
        report['metadataColumns'] = list(metadata[0]) if metadata else []
        report['metadataRows'] = len(metadata)
        report['metadataFirstRow'] = metadata[0] if metadata else None
        csi_compressed = fetch('chr21.bcf.csi', PUBLIC+'chr.sgdp.pub.21.bcf.csi')
        csi = complete_bgzf_prefix(csi_compressed)
        if not csi.startswith(b'CSI\x01') or len(csi) < 20:
            raise ValueError('Unsupported/truncated CSI')
        shift, depth, aux = struct.unpack_from('<3i', csi, 4)
        if not 0 <= aux <= 1048576 or not 0 <= shift <= 20 or not 0 <= depth <= 8 or len(csi) < 20+aux:
            raise ValueError('Invalid CSI header bounds')
        report['csi'] = {'minShift': shift, 'depth': depth, 'auxBytes': aux,
                         'referenceCount': struct.unpack_from('<i', csi, 16+aux)[0], 'inflatedBytes': len(csi)}
        compressed = b''
        for chunk in range(4):
            compressed += fetch(f'bcf-header-range-{chunk}.bin', PUBLIC+'chr.sgdp.pub.21.bcf', chunk*65536, (chunk+1)*65536-1)
            decoded = complete_bgzf_prefix(compressed)
            if len(decoded) < 9:
                continue
            if decoded[:5] not in (b'BCF\x02\x01', b'BCF\x02\x02'):
                raise ValueError('Unsupported BCF version')
            length = struct.unpack_from('<I', decoded, 5)[0]
            if length > 1048576:
                raise ValueError('BCF header budget exceeded')
            if len(decoded) < length+9:
                continue
            header = decoded[9:9+length].rstrip(b'\0').decode('utf-8')
            columns = next(line for line in header.splitlines() if line.startswith('#CHROM')).split('\t')
            report['header'] = {'version': list(decoded[:5]), 'samples': columns[9:], 'sampleCount': len(columns)-9,
                                'declaredReference': [line for line in header.splitlines() if line.startswith('##reference')],
                                'contigLines': [line for line in header.splitlines() if line.startswith('##contig')],
                                'formatLines': [line for line in header.splitlines() if line.startswith('##FORMAT')],
                                'sha256': hashlib.sha256(header.encode()).hexdigest()}
            with (destination/'bcf-header.txt').open('x') as stream:
                stream.write(header)
            break
        if 'header' not in report:
            raise ValueError('Header unavailable within four64KB ranges; no enlarged fallback')
        report['acquisitionState'] = 'metadata-index-header-probed-not-sample-authorized-or-model-validated'
        report['readmeSha256'] = hashlib.sha256(readme.encode()).hexdigest()
    except Exception as error:
        report['acquisitionState'] = 'rejected-partial-probe'
        report['error'] = str(error)
        raise
    finally:
        report.update({'requests': requests, 'downloadedBytes': downloaded, 'sources': evidence})
        with (destination/'probe.json').open('x') as stream:
            json.dump(report, stream, indent=2)
        print(json.dumps({key: report.get(key) for key in ('acquisitionState', 'error', 'requests', 'downloadedBytes', 'metadataColumns', 'metadataFirstRow', 'csi')}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('destination', type=pathlib.Path)
    parser.add_argument('--probe-public-metadata-index-header', action='store_true', required=True)
    args = parser.parse_args()
    run(args.destination)
