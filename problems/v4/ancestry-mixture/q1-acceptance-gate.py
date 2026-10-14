"""Root-pinned source-QC authority; an unconfigured None blocks before file access."""
import dataclasses
import hashlib
import json
import pathlib
import re
import weakref
import importlib.util

ARCHIVE=pathlib.Path('D:/BioLens-Verification-Archive')
ACCEPTANCE=ARCHIVE/'ancestry-mixture-q1-root-acceptance-v1.json'
PROTOCOL=pathlib.Path(__file__).with_name('approved-native-source-protocol-v1.json')
ROOT_ACCEPTANCE_SHA256='2f45772e77b11f4690a3afa58194f16cf0c63892ec55adc08258a0c887926ba0'
FULL=ARCHIVE/'ancestry-mixture-independent-semantic-full23770-v1'
SGDP=ARCHIVE/'ancestry-mixture-sgdp-full23770-v1'
REFERENCE=ARCHIVE/'ancestry-reference-1d340cd3'
FILES={'semanticReport':FULL/'semantic-report.json',
       'independentArtifactReceipt':ARCHIVE/'ancestry-mixture-independent-artifact-verification-v1.json',
       'approvedProtocol':PROTOCOL,'extractionReport':SGDP/'report-attempt-0.json',
       'markerOrder':REFERENCE/'GRCH37.sites','referenceDosage':REFERENCE/'GRCH37.sites.bin.gz',
       'referenceSamples':REFERENCE/'samples.panel'}
FILES.update({name:SGDP/(name+'.npy') for name in ('dosage','GP','PL','AD','GP-mask','PL-mask','AD-mask')})
HASH=re.compile(r'^[0-9a-f]{64}$')
_issued=weakref.WeakSet()
_spec=importlib.util.spec_from_file_location('gate_protocol',pathlib.Path(__file__).with_name('protocol-qc.py'))
_protocol=importlib.util.module_from_spec(_spec); _spec.loader.exec_module(_protocol)


@dataclasses.dataclass(frozen=True,eq=False)
class _Token:
    acceptance_sha256: str
    files: tuple
    sample_order: tuple
    marker_count: int


def digest(path):
    result=hashlib.sha256()
    with pathlib.Path(path).open('rb') as source:
        for block in iter(lambda:source.read(1048576),b''): result.update(block)
    return result.hexdigest()


def bounded_json(path,limit=2000000):
    path=pathlib.Path(path)
    if path.stat().st_size>limit: raise ValueError('Approval metadata byte bound')
    with path.open('rb') as source: raw=source.read(limit+1)
    if len(raw)>limit: raise ValueError('Approval metadata byte bound')
    return json.loads(raw)


def validate_document(receipt,protocol,semantic,artifact):
    """Pure fixture-testable checks. This function NEVER issues a real token."""
    keys={'schema','approvedFor','fileSha256','publicSampleOrder','counts','protocolIdentitySha256'}
    if type(receipt) is not dict or set(receipt)!=keys or receipt['schema']!='biolens-q1-root-acceptance/1' or receipt['approvedFor']!='caller-only-source-qc-not-fit':
        raise ValueError('Exact root source-QC receipt required')
    if type(receipt['fileSha256']) is not dict or set(receipt['fileSha256'])!=set(FILES) or any(type(v) is not str or not HASH.fullmatch(v) for v in receipt['fileSha256'].values()):
        raise ValueError('Complete fixed source hashes required')
    if receipt['counts']!={'markers':23770,'referenceSamples':2504,'publicSamples':278} or any(type(v) is not int for v in receipt['counts'].values()):
        raise ValueError('Full original source dimensions required')
    samples=receipt['publicSampleOrder']
    if type(samples) is not list or len(samples)!=278 or any(type(v) is not str or not v for v in samples) or len(set(samples))!=278:
        raise ValueError('Exact unique public sample identities required')
    if type(protocol) is not dict or set(protocol)!={'schema','approval','config'} or protocol['schema']!='biolens-approved-native-source-protocol/1' or protocol['approval']!='source-qc-only-not-fit':
        raise ValueError('Separately approved source-QC protocol required')
    canonical=json.dumps(protocol,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
    _protocol.validate(protocol['config'])
    if receipt['protocolIdentitySha256']!=hashlib.sha256(canonical).hexdigest(): raise ValueError('Approved protocol identity mismatch')
    if semantic.get('stage')!='full23770' or semantic.get('status')!='passed' or semantic.get('completeIndependentSemanticComparison') is not True or semantic.get('sampleOrder')!=samples:
        raise ValueError('Pilot/rejected/foreign semantic evidence')
    if semantic.get('derivedArraySha256')!={name:receipt['fileSha256'][name] for name in ('dosage','GP','PL','AD','GP-mask','PL-mask','AD-mask')} or semantic.get('markerOrderSha256')!=receipt['fileSha256']['markerOrder']:
        raise ValueError('Full semantic proof not bound to accepted source arrays/markers')
    if artifact.get('artifactVerificationPassed') is not True or artifact.get('semanticReportSha256')!=receipt['fileSha256']['semanticReport'] or artifact.get('targets')!=23770 or artifact.get('samples')!=278 or artifact.get('fitApproved') is not False:
        raise ValueError('Independent artifact evidence not bound to accepted full report')
    for key in ('targets','samples'):
        if type(artifact.get(key)) is not int: raise ValueError('Literal artifact counts required')
    return True


def verify_root_acceptance():
    if ROOT_ACCEPTANCE_SHA256 is None:
        raise ValueError('Root has not anchored full-semantic/protocol approval')
    if any(ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400) for ancestor in (ACCEPTANCE,*ACCEPTANCE.parents)):
        raise ValueError('Acceptance anchor reparse path forbidden')
    if not HASH.fullmatch(ROOT_ACCEPTANCE_SHA256) or digest(ACCEPTANCE)!=ROOT_ACCEPTANCE_SHA256:
        raise ValueError('Changed root acceptance anchor')
    receipt=bounded_json(ACCEPTANCE)
    if type(receipt.get('fileSha256')) is not dict or set(receipt['fileSha256'])!=set(FILES): raise ValueError('Fixed file authority required')
    for key,path in FILES.items():
        if any(ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400) for ancestor in (path,*path.parents)) or digest(path)!=receipt['fileSha256'][key]: raise ValueError('Changed/reparse approved source '+key)
    protocol=bounded_json(PROTOCOL)
    semantic=bounded_json(FILES['semanticReport'])
    artifact=bounded_json(FILES['independentArtifactReceipt'])
    validate_document(receipt,protocol,semantic,artifact)
    token=_Token(ROOT_ACCEPTANCE_SHA256,tuple(sorted(receipt['fileSha256'].items())),tuple(receipt['publicSampleOrder']),23770)
    _issued.add(token)
    return token


def reverify(token):
    if type(token) is not _Token or token not in _issued: raise ValueError('No issued root intake token')
    fresh=verify_root_acceptance()
    if (fresh.acceptance_sha256,fresh.files,fresh.sample_order)!=(token.acceptance_sha256,token.files,token.sample_order):
        raise ValueError('Source approval changed after intake')
    return True
