"""Opt-in frozen20-site public278 coverage/QC probe, bounded streaming transport."""
import argparse
import collections
import hashlib
import importlib.util
import json
import pathlib
import struct
import time
import urllib.request

HERE = pathlib.Path(__file__).parent


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE/filename)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def site_identity(bcf, shared):
    reader = bcf.Reader(shared)
    chromosome, position, rlen = reader.unpack('<3i')
    reader.take(4)
    infos, alleles, packed = reader.unpack('<HHI')
    if chromosome != 0 or position < 0 or rlen < 1 or not 1 <= alleles <= 100:
        raise ValueError('Malformed site identity')
    reader.typed()
    bases = [reader.typed() for _ in range(alleles)]
    return position+1, bases


def complete_frames(raw):
    """Find whole compressed frames; actual inflate/CRC verified by bcf.bgzf_prefix."""
    cursor = 0
    while cursor+18 <= len(raw):
        if raw[cursor:cursor+4] != b'\x1f\x8b\x08\x04':
            raise ValueError('BGZF alignment corruption')
        length = struct.unpack_from('<H', raw, cursor+10)[0]
        if cursor+12+length > len(raw):
            break
        extra, size = cursor+12, None
        while extra < cursor+12+length:
            if extra+4 > cursor+12+length:
                raise ValueError('BGZF extra truncation')
            name, count = raw[extra:extra+2], struct.unpack_from('<H', raw, extra+2)[0]
            extra += 4
            if extra+count > cursor+12+length:
                raise ValueError('BGZF extra length')
            if name == b'BC' and count == 2:
                size = struct.unpack_from('<H', raw, extra)[0]+1
            extra += count
        if size is None or not 18 <= size <= 65536:
            raise ValueError('BGZF size missing')
        if cursor+size > len(raw):
            break
        cursor += size
    return cursor


def quality(bcf, record, samples, regions):
    gt = record['fields'].get(5)
    if gt is None:
        raise ValueError('GT absent')
    doses = [bcf.dosage(value, gt['kind']) for value in gt['values']]
    summaries = {}
    for key, name, width in ((7, 'GP', 3), (9, 'PL', 3), (10, 'AD', 2)):
        field = record['fields'].get(key)
        if field is None:
            summaries[name] = {'present': False}
            continue
        missing, invalid, complete = 0, 0, 0
        for values in field['values']:
            if not values or all(value is None for value in values):
                missing += 1
                continue
            valid = len(values) == width and all(value is not None for value in values)
            if valid and name == 'GP':
                valid = field['kind'] == 5 and all(0 <= value <= 1 for value in values) and abs(sum(values)-1) <= .001
            elif valid:
                valid = field['kind'] in (1, 2, 3) and all(type(value) is int and value >= 0 for value in values)
            complete += int(valid)
            invalid += int(not valid)
        summaries[name] = {'present': True, 'kind': field['kind'], 'completeSamples': complete,
                           'missingSamples': missing, 'invalidSamples': invalid}
    return {'dosageCounts': dict(collections.Counter(map(str, doses))),
            'americaMetadataDosageCounts': dict(collections.Counter(str(dose) for sample, dose in zip(samples, doses) if regions[sample] == 'America')),
            'formatQC': summaries, 'samples': [{'id': sample, 'dosage': dose} for sample, dose in zip(samples, doses)],
            'rawFields': record['fields']}


def run(reference, destination):
    if destination.exists():
        raise ValueError('No evidence overwrite')
    destination.mkdir()
    bcf, authority = load('bcf', 'bcf-marker.py'), load('authority', 'audit-sgdp-header.py')
    plan = json.loads((HERE/'sgdp-coverage20-plan-v1.json').read_bytes())
    previous = HERE/'sgdp-public-probe-v2'
    prior = json.loads((previous/'probe.json').read_bytes())
    saved = json.loads((HERE/'sgdp-public-header-authority-v2.json').read_bytes())
    samples = prior['header']['samples']
    if hashlib.sha256((previous/'probe.json').read_bytes()).hexdigest() != saved['probeSha256'] or hashlib.sha256((previous/'metadata.txt').read_bytes()).hexdigest() != saved['metadataSha256']:
        raise ValueError('Pinned authority proof mismatch')
    header_prefix = bcf.bgzf_prefix((previous/'bcf-header-range-0.bin').read_bytes())
    if header_prefix[:5] != b'BCF\x02\x02':
        raise ValueError('RequireBCF2.2 magic')
    header_length = struct.unpack_from('<I', header_prefix, 5)[0]
    header = header_prefix[9:9+header_length]
    if len(header) != header_length or not header.endswith(b'\0') or header[:-1].decode().splitlines()[-1].split('\t')[9:] != samples:
        raise ValueError('Actual bounded header/sample identity mismatch')
    if authority.audit((previous/'metadata.txt').read_bytes(), samples)['samples'] != saved['samples'] or len(samples) != 278:
        raise ValueError('Public278 authorization mismatch')
    if hashlib.sha256((reference/'GRCH37.sites').read_bytes()).hexdigest() != plan['sitesSha256']:
        raise ValueError('Frozen marker identity mismatch')
    if hashlib.sha256((previous/'chr21.bcf.csi').read_bytes()).hexdigest() != plan['csiSha256']:
        raise ValueError('CSI identity mismatch')
    regions = {row['headerSample']: row['region'] for row in saved['samples']}
    targets = {int(row['marker'].split(':')[1]): {'marker': row['marker'], 'originalRow': row['originalRow'],
                'status': 'unresolved', 'observedAlleles': []} for row in plan['targets']}
    requests, downloaded, records = 8, 730281, 0
    ranges, started, failure = [], time.monotonic(), None
    etag = prior['sources']['bcf-header-range-0.bin']['etag']
    total = int(prior['sources']['bcf-header-range-0.bin']['contentRange'].split('/')[-1])
    url = 'https://sharehost.hms.harvard.edu/genetics/reich_lab/sgdp/phased_data2021/chr.sgdp.pub.21.bcf'
    def fetch(begin, end):
        nonlocal requests, downloaded
        if time.monotonic()-started > 1200:
            raise TimeoutError('Original20-minute time cap exceeded')
        if requests >= 80 or end-begin+1 > 262144 or downloaded+end-begin+1 > 20971520:
            raise ValueError('Aggregate80HTTP/20MiB cap exhausted')
        requests += 1
        with urllib.request.urlopen(urllib.request.Request(url, headers={'Range': f'bytes={begin}-{end}', 'If-Match': etag, 'Accept-Encoding': 'identity'}), timeout=30) as response:
            if response.geturl() != url or response.status != 206 or response.headers.get('ETag') != etag or response.headers.get('Content-Range') != f'bytes {begin}-{end}/{total}':
                raise ValueError('Strict206/ETag/source length violated')
            raw = response.read(end-begin+2)
        downloaded += len(raw)
        if len(raw) != end-begin+1:
            raise ValueError('Range length mismatch')
        filename = f'range-{len(ranges):03d}.bin'
        with (destination/filename).open('xb') as stream:
            stream.write(raw)
        ranges.append({'file': filename, 'start': begin, 'end': end, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'etag': etag})
        return raw
    try:
        for begin, end in plan['coalescedIntervalsInclusive']:
            contained = [row for row in plan['targets'] if any(start == begin or begin <= start <= end for start, stop in row['compressedIntervalsInclusive'])]
            positions = {int(row['marker'].split(':')[1]) for row in contained}
            virtual_starts = [chunk[0] for row in contained for data_bin in row['dataBins'] for chunk in data_bin['chunks'] if chunk[0] >> 16 == begin]
            if not virtual_starts:
                raise ValueError('Missing aligned virtual start')
            skip = min(value & 65535 for value in virtual_starts)
            compressed, decoded, last_position = b'', b'', -1
            for start in range(begin, end+1, 262144):
                compressed += fetch(start, min(start+262143, end))
                count = complete_frames(compressed)
                incoming = bcf.bgzf_prefix(compressed[:count])
                compressed = compressed[count:]
                if skip:
                    if len(incoming) < skip:
                        raise ValueError('Initial virtual offset unavailable')
                    incoming, skip = incoming[skip:], 0
                decoded += incoming
                if len(decoded) > 8388608:
                    raise ValueError('Decoded carry exceeds8MiB')
                cursor = 0
                while cursor+8 <= len(decoded):
                    shared_size, individual_size = struct.unpack_from('<II', decoded, cursor)
                    if not 24 <= shared_size <= 1048576 or individual_size > 1048576:
                        raise ValueError('BCF record bounds')
                    finish = cursor+8+shared_size+individual_size
                    if finish > len(decoded):
                        break
                    shared, individual = decoded[cursor+8:cursor+8+shared_size], decoded[cursor+8+shared_size:finish]
                    position, alleles = site_identity(bcf, shared)
                    if position < last_position:
                        raise ValueError('Nonmonotone chromosome records')
                    last_position = position
                    records += 1
                    if records > 200000:
                        raise ValueError('Record census bound exceeded')
                    if position in positions:
                        target = targets[position]
                        target['observedAlleles'].append(alleles)
                        expected = target['marker'].split(':')[2:]
                        if alleles == expected:
                            if target['status'] == 'present':
                                raise ValueError('Duplicate exact target')
                            parsed = bcf.record(shared, individual, 278)
                            target.update({'status': 'present', 'quality': quality(bcf, parsed, samples, regions)})
                        elif target['status'] != 'present':
                            target['status'] = 'allele-mismatch'
                    cursor = finish
                decoded = decoded[cursor:]
            # Full indexed chunks plus one block carry were scanned. Crossing each
            # missing target proves absence; do not equate incomplete scan with absence.
            for position in positions:
                if targets[position]['status'] == 'unresolved' and last_position > position:
                    targets[position]['status'] = 'absent'
                targets[position]['lastScannedPosition'] = last_position
    except Exception as error:
        failure = str(error)
    finally:
        report = {'schema': 'biolens-sgdp-frozen20-coverage/1', 'planSha256': hashlib.sha256((HERE/'sgdp-coverage20-plan-v1.json').read_bytes()).hexdigest(),
                  'state': 'partial-failure' if failure else 'complete-bounded-probe', 'error': failure,
                  'aggregateRequests': requests, 'aggregateDownloadedBytes': downloaded, 'ranges': ranges,
                  'recordHeadersScanned': records, 'elapsedSeconds': time.monotonic()-started,
                  'targets': list(targets.values()), 'statusCounts': dict(collections.Counter(row['status'] for row in targets.values())),
                  'publicSampleCount': 278, 'restrictedSamplesUsed': False, 'validatedReference': False, 'validatedModel': False,
                  'limitations': 'Exact20-site coverage/QC only; imputed genotype agreement not gold truth, America metadata not pure ancestry; no absence-as-REF or replacement'}
        with (destination/'probe.json').open('x') as stream:
            json.dump(report, stream, indent=2, allow_nan=False)
        print(json.dumps({key: report[key] for key in ('state', 'error', 'aggregateRequests', 'aggregateDownloadedBytes', 'recordHeadersScanned', 'elapsedSeconds', 'statusCounts')}))
    if failure:
        raise ValueError(failure)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('reference', type=pathlib.Path)
    parser.add_argument('destination', type=pathlib.Path)
    parser.add_argument('--probe-frozen20-public-sites', action='store_true', required=True)
    args = parser.parse_args()
    run(args.reference, args.destination)
