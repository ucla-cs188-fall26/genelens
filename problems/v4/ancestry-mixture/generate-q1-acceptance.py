"""Explicit metadata-only root receipt authoring; import performs no data IO.

No arguments, arbitrary paths, approval flags, NumPy, DLLs, network or genotype
parsing. Running requires a separate root GO; generated receipt does not anchor
the gate or authorize Q1 construction. It refuses to replace an anchored gate.
"""
import hashlib
import importlib.util
import json
import os
import pathlib
import subprocess

HERE=pathlib.Path(__file__).parent
spec=importlib.util.spec_from_file_location('acceptance_author_gate',HERE/'q1-acceptance-gate.py')
gate=importlib.util.module_from_spec(spec)
import sys
sys.modules[spec.name]=gate
spec.loader.exec_module(gate)

SEMANTIC_SHA='644d4ea39ce7efa953f61ec0b15098ccf3110ab75e11e7dbf6fef6288578b94e'
ARTIFACT_SHA='9e186b3ce2d3a9a23e62f8358e095b4a72989c335e66ac09f84c3f34327c0b1e'
# Independently retained original reference acquisition evidence, not hashes
# guessed from whatever files happen to be present at approval time.
REFERENCE_SHA={
    'markerOrder':'d2abfc35d67d4955159d0c4ed067b54861651ababb0f4efa43977594f9ba297d',
    'referenceDosage':'61cf27b489292bc8c5670199845f690667b64bfa58035aa3a67d4474c7c1e0ef',
    'referenceSamples':'b4023dc6ee2d62ee89c8d4d347db4d348e65518d66d346574cdae7a4bbd76858',
}


def run():
    if ARTIFACT_SHA is None or not gate.HASH.fullmatch(ARTIFACT_SHA):
        raise ValueError('Exact root-accepted independent artifact SHA is not pinned')
    if gate.ROOT_ACCEPTANCE_SHA256 is not None:
        raise ValueError('Authoring does not replace an existing gate anchor')
    if gate.ACCEPTANCE.exists(): raise ValueError('Exclusive receipt already exists; no overwrite/resume')
    archive=gate.ARCHIVE.resolve(strict=True)
    if gate.ACCEPTANCE.parent.resolve()!=archive: raise ValueError('Fixed archive receipt path required')
    for path in (gate.ACCEPTANCE,*gate.FILES.values()):
        for ancestor in (path,*path.parents):
            if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400):
                raise ValueError('Reparse acceptance/source path')
    if sum(path.stat().st_size for path in gate.FILES.values())>512*1024**2:
        raise ValueError('Fixed source hashing byte budget exceeded')
    hashes={key:gate.digest(path) for key,path in gate.FILES.items()}
    if any(hashes[key]!=expected for key,expected in REFERENCE_SHA.items()):
        raise ValueError('Original reference acquisition identity changed')
    if hashes['semanticReport']!=SEMANTIC_SHA or hashes['independentArtifactReceipt']!=ARTIFACT_SHA:
        raise ValueError('Changed root-accepted scientific evidence')
    protocol=gate.bounded_json(gate.PROTOCOL)
    semantic=gate.bounded_json(gate.FILES['semanticReport'])
    artifact=gate.bounded_json(gate.FILES['independentArtifactReceipt'])
    extraction=gate.bounded_json(gate.FILES['extractionReport'],8000000)
    if hashes['extractionReport']!=semantic['sourcePins']['extractionReportSha256']:
        raise ValueError('Original extraction receipt identity changed')
    samples=semantic.get('sampleOrder')
    if extraction.get('sampleOrder')!=samples or extraction.get('arraySha256')!={key:hashes[key] for key in ('dosage','GP','PL','AD','GP-mask','PL-mask','AD-mask')}:
        raise ValueError('Extraction sample/array metadata identity mismatch')
    receipt={'schema':'biolens-q1-root-acceptance/1','approvedFor':'caller-only-source-qc-not-fit',
             'fileSha256':hashes,'publicSampleOrder':samples,
             'counts':{'markers':23770,'referenceSamples':2504,'publicSamples':278},
             'protocolIdentitySha256':hashlib.sha256(json.dumps(protocol,sort_keys=True,separators=(',',':'),allow_nan=False).encode()).hexdigest()}
    gate.validate_document(receipt,protocol,semantic,artifact)
    raw=json.dumps(receipt,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
    if len(raw)>2000000: raise ValueError('Bounded acceptance receipt required')
    with gate.ACCEPTANCE.open('xb') as output:
        if output.write(raw)!=len(raw): raise OSError('Short acceptance write')
        output.flush(); os.fsync(output.fileno())
    return {'path':str(gate.ACCEPTANCE),'sha256':hashlib.sha256(raw).hexdigest(),
            'bytes':len(raw),'gateAnchored':False,'q1Started':False,'fitApproved':False}


if __name__=='__metadata_child__':
    print(json.dumps(run(),separators=(',',':')))
elif __name__=='__main__':
    if len(sys.argv)!=1: raise SystemExit('No caller parameters permitted')
    env=dict(os.environ)
    for name in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS'):
        env[name]='1'
    command=[sys.executable,'-B','-c',
        'import runpy; runpy.run_path('+repr(str(pathlib.Path(__file__).resolve()))+',run_name="__metadata_child__")']
    completed=subprocess.run(command,env=env,timeout=300)
    raise SystemExit(completed.returncode)
