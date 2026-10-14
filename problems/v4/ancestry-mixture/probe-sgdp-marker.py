"""Opt-in ONE first-peddy-chr21-marker probe; no bulk reference extraction."""
import argparse
import collections
import hashlib
import importlib.util
import json
import pathlib
import re
import struct
import urllib.request

HERE = pathlib.Path(__file__).parent


def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE/filename)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def run(reference, destination):
    if destination.exists():
        raise ValueError('Evidence overwrite forbidden')
    destination.mkdir()
    transport = module('transport', 'probe-sgdp.py')
    bcf = module('bcf', 'bcf-marker.py')
    audit = module('authority', 'audit-sgdp-header.py')
    previous = HERE/'sgdp-public-probe-v2'
    report = {'schema': 'biolens-sgdp-one-marker-probe/1', 'validatedReference': False,
              'validatedModel': False, 'restrictedSamplesUsed': False,
              'priorRequests': 7, 'priorDownloadedBytes': 468137, 'ranges': []}
    requests, downloaded = 7, 468137
    try:
        # Recompute public authorization from byte-pinned metadata and header.
        saved_authority = json.loads((HERE/'sgdp-public-header-authority-v2.json').read_bytes())
        if hashlib.sha256((previous/'metadata.txt').read_bytes()).hexdigest() != saved_authority['metadataSha256']:
            raise ValueError('Metadata authority byte mismatch')
        prior = json.loads((previous/'probe.json').read_bytes())
        if hashlib.sha256((previous/'probe.json').read_bytes()).hexdigest() != saved_authority['probeSha256']:
            raise ValueError('Header authority proof mismatch')
        samples = prior['header']['samples']
        recomputed = audit.audit((previous/'metadata.txt').read_bytes(), samples)
        if len(samples) != 278 or recomputed['samples'] != saved_authority['samples'] or [row['headerSample'] for row in saved_authority['samples']] != samples:
            raise ValueError('Public ordered sample membership mismatch')
        target = next(line for line in (reference/'GRCH37.sites').read_text().splitlines() if line.startswith('21:'))
        chromosome, position, ref, alt = target.split(':')
        position = int(position)
        report['target'] = {'originalMarker': target, 'selection': 'FIRST original peddy GRCh37 chr21 row; no genotype-based choice',
                            'sitesSha256': hashlib.sha256((reference/'GRCH37.sites').read_bytes()).hexdigest()}
        prefix = transport.complete_bgzf_prefix((previous/'bcf-header-range-0.bin').read_bytes())
        if prefix[:5] != b'BCF\x02\x02':
            raise ValueError('Require BCF2.2')
        length = struct.unpack_from('<I', prefix, 5)[0]
        header = prefix[9:9+length]
        if len(header) != length or not header.endswith(b'\0') or header[:-1].decode().splitlines()[-1].split('\t')[9:] != samples:
            raise ValueError('Header length/order mismatch')
        chunks, bins = bcf.point_chunks(transport.complete_bgzf_prefix((previous/'chr21.bcf.csi').read_bytes()), position)
        report['queryBins'] = bins
        report['virtualChunks'] = chunks
        url = transport.PUBLIC+'chr.sgdp.pub.21.bcf'
        expected_etag = prior['sources']['bcf-header-range-0.bin']['etag']
        total = int(prior['sources']['bcf-header-range-0.bin']['contentRange'].split('/')[-1])
        def fetch(start, end):
            nonlocal requests, downloaded
            cached_path = HERE/'sgdp-public-marker-probe-v3'/'probe.json'
            cached = json.loads(cached_path.read_bytes())
            for entry in cached['ranges']:
                if entry['start'] == start and entry['end'] == end and entry['etag'] == expected_etag and entry['totalBytes'] == total:
                    raw = (cached_path.parent/entry['file']).read_bytes()
                    if hashlib.sha256(raw).hexdigest() != entry['sha256']:
                        raise ValueError('Cached transport SHA mismatch')
                    report['ranges'].append({**entry, 'cachedFrom': str(cached_path.parent), 'newRequest': False})
                    return raw
            if requests >= 32 or end-start+1 > 262144 or downloaded+end-start+1 > 8388608:
                raise ValueError('Aggregate32 requests/8MB or256KB range budget exhausted')
            requests += 1
            request = urllib.request.Request(url, headers={'Range': f'bytes={start}-{end}', 'Accept-Encoding': 'identity', 'If-Match': expected_etag})
            with urllib.request.urlopen(request, timeout=30) as response:
                if response.geturl() != url or response.status != 206 or response.headers.get('Content-Range') != f'bytes {start}-{end}/{total}' or response.headers.get('ETag') != expected_etag:
                    raise ValueError('Exact206/unchangedETag/total/URL required')
                raw = response.read(end-start+2)
                downloaded += len(raw)
                if len(raw) != end-start+1:
                    raise ValueError('Range byte count mismatch')
                name = f'range-{len(report["ranges"]):02d}.bin'
                (destination/name).write_bytes(raw)
                report['ranges'].append({'file': name, 'start': start, 'end': end, 'bytes': len(raw),
                                         'sha256': hashlib.sha256(raw).hexdigest(), 'etag': expected_etag, 'totalBytes': total, 'url': url})
                return raw
        found, neighbors, seen = [], [], set()
        for begin, end in chunks:
            compressed_start, offset = begin >> 16, begin & 65535
            stop = min(total-1, (end >> 16)+65535)
            compressed, cursor, start = b'', offset, compressed_start
            observed_position = -1
            while start <= stop:
                last = min(start+262143, stop)
                compressed += fetch(start, last)
                decoded = bcf.bgzf_prefix(compressed)
                while cursor+8 <= len(decoded):
                    shared_size, individual_size = struct.unpack_from('<II', decoded, cursor)
                    if not 24 <= shared_size <= 1048576 or individual_size > 1048576:
                        raise ValueError('Record payload bounds')
                    final = cursor+8+shared_size+individual_size
                    if final > len(decoded):
                        break
                    shared = decoded[cursor+8:cursor+8+shared_size]
                    individual = decoded[cursor+8+shared_size:final]
                    observed_position = struct.unpack_from('<i', shared, 4)[0]+1
                    if abs(observed_position-position) <= 100 or observed_position == position:
                        item = bcf.record(shared, individual, len(samples))
                        key = (item['position'], tuple(item['alleles']))
                        if key not in seen:
                            seen.add(key)
                            neighbors.append({'position': item['position'], 'alleles': item['alleles']})
                            if item['position'] == position:
                                if item['alleles'] != [ref, alt]:
                                    raise ValueError('Exact target REF/ALT mismatch')
                                found.append(item)
                    cursor = final
                    if observed_position > position:
                        break
                if found or (cursor >= 8 and observed_position > position):
                    break
                start = last+1
            if found:
                break
        report['neighbors'] = neighbors
        if len(found) != 1:
            raise ValueError('Exact marker absent/ambiguous; NEVER infer REF from absence')
        item = found[0]
        if 5 not in item['fields']:
            raise ValueError('GT missing')
        gt = item['fields'][5]
        dosages = [bcf.dosage(value, gt['kind']) for value in gt['values']]
        qc = {}
        for key, name, expected in ((7, 'GP', 3), (9, 'PL', 3), (10, 'AD', 2)):
            if key not in item['fields']:
                qc[name] = {'present': False}
                continue
            field = item['fields'][key]
            missing = 0
            for values in field['values']:
                if not values or all(value is None for value in values):
                    missing += 1
                    continue
                if len(values) != expected or any(value is None for value in values):
                    raise ValueError(f'{name} incomplete vector')
                if name == 'GP':
                    if field['kind'] != 5 or any(not 0 <= value <= 1 for value in values) or abs(sum(values)-1) > .001:
                        raise ValueError('GP probability contract failed')
                elif field['kind'] not in (1, 2, 3) or any(type(value) is not int or value < 0 for value in values):
                    raise ValueError(f'{name} literal nonnegative integer contract failed')
            qc[name] = {'present': True, 'missingSamples': missing, 'type': field['kind']}
        report.update({'state': 'one-marker-transport-QC-probed', 'dosageCounts': dict(collections.Counter(map(str, dosages))),
                       'samples': [{'id': sample, 'dosage': value} for sample, value in zip(samples, dosages)], 'formatQC': qc,
                       'interpretation': 'Public sample authorization and ONE exact marker transport only; not whole-build equivalence, pure ancestry or unbiased Native reference validation'})
    except Exception as error:
        report.update({'state': 'rejected-partial-probe', 'error': str(error)})
        raise
    finally:
        report.update({'aggregateRequests': requests, 'aggregateDownloadedBytes': downloaded})
        with (destination/'probe.json').open('x') as stream:
            json.dump(report, stream, indent=2, allow_nan=False)
        print(json.dumps({key: report.get(key) for key in ('state', 'error', 'aggregateRequests', 'aggregateDownloadedBytes', 'dosageCounts', 'formatQC')}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('reference', type=pathlib.Path)
    parser.add_argument('destination', type=pathlib.Path)
    parser.add_argument('--probe-one-public-chr21-marker', action='store_true', required=True)
    args = parser.parse_args()
    run(args.reference, args.destination)
