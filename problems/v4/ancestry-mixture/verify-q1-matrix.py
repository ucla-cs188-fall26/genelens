"""Independent inert, bounded raw-NPY matrix artifact verifier; no NumPy or fit."""
import ast
import hashlib
import json
import pathlib
import struct

ARCHIVE = pathlib.Path('D:/BioLens-Verification-Archive')
ROOT = ARCHIVE / 'ancestry-mixture-q1-matrix-v1'
OUTPUT = ARCHIVE / 'ancestry-mixture-q1-matrix-verification-v1.json'
RECEIPT_SHA = '2251e09808ab2c8c8daccf7add403baa7fdaf89e690a11328cded7ccb701214b'
MATRIX_SHA = '3ad21251793628ad86298d9a7b7ca46b57603dabca68609eb95472b498a27e7a'
ACCEPTANCE_SHA = '2f45772e77b11f4690a3afa58194f16cf0c63892ec55adc08258a0c887926ba0'


def verify():
    for path in (ROOT, OUTPUT, *ROOT.parents):
        if path.exists() and (path.is_symlink() or getattr(path.stat(), 'st_file_attributes', 0) & 0x400):
            raise ValueError('Reparse artifact path forbidden')
    if OUTPUT.exists():
        raise ValueError('Exclusive verification output required; no overwrite')
    if {p.name for p in ROOT.iterdir()} != {'matrix-receipt.json', 'q1-dosage.npy'}:
        raise ValueError('Unexpected matrix artifact tree')
    source = ROOT / 'matrix-receipt.json'
    if source.stat().st_size > 2_000_000:
        raise ValueError('Receipt metadata bound')
    raw = source.read_bytes()
    if hashlib.sha256(raw).hexdigest() != RECEIPT_SHA:
        raise ValueError('Changed accepted matrix receipt')
    receipt = json.loads(raw)
    if receipt['rootAcceptanceSha256'] != ACCEPTANCE_SHA or receipt['matrixSha256'] != MATRIX_SHA:
        raise ValueError('Changed source identity')
    if any(receipt.get(k) is not False for k in ('qcStarted', 'fitApproved', 'calibrationEvaluated', 'finalTestEvaluated')):
        raise ValueError('Source-only scientific flags required')
    ids = receipt['sourceQualifiedIds']
    if len(ids) != 2782 or ids != sorted(set(ids)) or sum(v.startswith('1KG:') for v in ids) != 2504 or sum(v.startswith('SGDP:') for v in ids) != 278:
        raise ValueError('Full source identity universe required')
    if hashlib.sha256(json.dumps(ids, separators=(',', ':')).encode()).hexdigest() != receipt['identitySha256']:
        raise ValueError('Identity order mismatch')
    path = ROOT / 'q1-dosage.npy'
    if path.stat().st_size != 66_128_268 or receipt['matrixBytes'] != path.stat().st_size:
        raise ValueError('Exact bounded physical NPY required')
    digest = hashlib.sha256()
    counts = {str(i): 0 for i in range(4)}
    with path.open('rb') as stream:
        prefix = stream.read(8)
        if prefix != b'\x93NUMPY\x01\x00':
            raise ValueError('Expected exact NPY version1')
        size = stream.read(2)
        header_bytes = struct.unpack('<H', size)[0]
        if header_bytes > 4096:
            raise ValueError('NPY header bound')
        header = stream.read(header_bytes)
        literal = ast.literal_eval(header.decode('ascii').strip())
        if literal != {'descr': '|u1', 'fortran_order': False, 'shape': (2782, 23770)}:
            raise ValueError('Exact sample-major uint8 NPY identity required')
        digest.update(prefix + size + header)
        total = 0
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
            total += len(chunk)
            observed = [chunk.count(bytes([i])) for i in range(4)]
            if sum(observed) != len(chunk):
                raise ValueError('Invalid literal dosage; missing must remain3')
            for i, value in enumerate(observed):
                counts[str(i)] += value
    if total != 2782 * 23770 or digest.hexdigest() != MATRIX_SHA or counts != receipt['dosageCounts']:
        raise ValueError('Full matrix hash/cell census mismatch')
    proof = {'schema': 'biolens-q1-matrix-verification/1', 'matrixVerificationPassed': True,
             'matrixReceiptSha256': RECEIPT_SHA, 'matrixSha256': MATRIX_SHA,
             'sourceAcceptanceSha256': ACCEPTANCE_SHA, 'shape': [2782, 23770],
             'cells': total, 'dosageCounts': counts, 'identitySha256': receipt['identitySha256'],
             'verifierSourceSha256': hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(),
             'qcStarted': False, 'fitApproved': False, 'calibrationEvaluated': False,
             'finalTestEvaluated': False,
             'scope': 'Artifact integrity and full literal census only; not independent genotype truth or model accuracy'}
    encoded = json.dumps(proof, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()
    import os
    with OUTPUT.open('xb') as output:
        if output.write(encoded) != len(encoded):
            raise OSError('Short verification receipt')
        output.flush()
        os.fsync(output.fileno())
    return hashlib.sha256(encoded).hexdigest()


if __name__ == '__main__':
    print(verify())
