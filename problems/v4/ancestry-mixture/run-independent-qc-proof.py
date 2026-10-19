"""Future independently reconstructed QC proof; import is inert, anchor absent."""
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import subprocess
import sys
import time

HERE=pathlib.Path(__file__).parent
ARCHIVE=pathlib.Path('D:/BioLens-Verification-Archive')
QC=ARCHIVE/'ancestry-mixture-q1-qc-v1'
PLAN=ARCHIVE/'ancestry-mixture-q1-qc-proof-root-plan-v1.json'
OUTPUT=ARCHIVE/'ancestry-mixture-q1-qc-independent-verification-v1.json'
FILES={'report':QC/'qc-report.json','acceptance':QC/'qc-acceptance.json','binary':QC/'pairs.bin','footer':QC/'complete.json',
       'matrix':ARCHIVE/'ancestry-mixture-q1-matrix-v1'/'q1-dosage.npy',
       'matrixReceipt':ARCHIVE/'ancestry-mixture-q1-matrix-v1'/'matrix-receipt.json',
       'matrixVerification':ARCHIVE/'ancestry-mixture-q1-matrix-verification-v1.json',
       'qcRootPlan':ARCHIVE/'ancestry-mixture-q1-qc-root-plan-v1.json',
       'panel':ARCHIVE/'ancestry-reference-1d340cd3'/'samples.panel',
       'pedigree':HERE/'official-pedigree-v1'/'integrated_call_samples_v3.20200731.ALL.ped',
       'publicMetadata':HERE/'sgdp-public-probe-v2'/'metadata.txt',
       'protocol':HERE/'approved-native-source-protocol-v1.json'}
PRODUCERS=('run-independent-qc-proof.py','verify-q1-qc-closure.py','read-qc-ledger.py','pedigree-authority.py','protocol-qc.py')
THREADS=('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS')

def load(name):
    spec=importlib.util.spec_from_file_location('proof_'+name.replace('-','_'),HERE/(name+'.py'))
    module=importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module
AUTHORITY=load('q1-qc-proof-root-authority')

def sha(path):
    result=hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda:source.read(1048576),b''): result.update(block)
    return result.hexdigest()

def metadata(path):
    with path.open('rb') as source: raw=source.read(8000001)
    if len(raw)>8000000: raise ValueError('Bounded metadata required')
    return json.loads(raw)

def verify_qc_tree(directory):
    entries=list(directory.iterdir())
    if {path.name for path in entries}!={'pairs.bin','complete.json','qc-report.json','qc-acceptance.json'} or any(not path.is_file() or path.is_symlink() or getattr(path.stat(),'st_file_attributes',0)&0x400 for path in entries):
        raise ValueError('Only original accepted QC artifact tree allowed')

def validate_receipts(report,acceptance,matrix_receipt,root_plan,plan):
    """Pure lineage/scope checks, never a source of launch authority."""
    if type(report) is not dict or report.get('schema')!='biolens-q1-combined-source-qc/1' or report.get('complete') is not True:
        raise ValueError('Complete combined-source QC schema required')
    if type(acceptance) is not dict or acceptance.get('schema')!='biolens-q1-qc-stage-acceptance/1' or acceptance.get('complete') is not True or acceptance.get('fitApproved') is not False:
        raise ValueError('QC-only final stage acceptance required')
    for key,count in [('processedPairs',3868371),('expectedPairs',3868371),('sampleCount',2782),('markerCount',23770)]:
        if type(report.get(key)) is not int or report[key]!=count: raise ValueError('Full literal census required')
    if type(report.get('unknownPairs')) is not int or not 0<=report['unknownPairs']<=3868371:
        raise ValueError('Literal unknown census required')
    if any(report.get(key) is not False for key in ('fitApproved','partitioned','frequenciesFitted','calibrationEvaluated','finalTestEvaluated')):
        raise ValueError('QC-only scope required')
    elapsed=acceptance.get('elapsedSecondsThroughFinalValidation')
    if type(elapsed) not in (int,float) or not 0<=elapsed<=300:
        raise ValueError('Bounded accepted QC stage required')
    if type(matrix_receipt) is not dict or matrix_receipt.get('schema')!='biolens-q1-matrix-only/1' or matrix_receipt.get('complete') is not True:
        raise ValueError('Complete original matrix receipt required')
    ids=matrix_receipt.get('sourceQualifiedIds')
    if type(ids) is not list or len(ids)!=2782 or any(type(v) is not str or not v for v in ids) or ids!=sorted(set(ids)):
        raise ValueError('Exact ordered source identity required')
    if sum(name.startswith('1KG:') for name in ids)!=2504 or sum(name.startswith('SGDP:') for name in ids)!=278:
        raise ValueError('Exact original two-source identity required')
    identity=hashlib.sha256(json.dumps(ids,separators=(',',':')).encode()).hexdigest()
    if matrix_receipt.get('identitySha256')!=identity: raise ValueError('Independent source identity digest mismatch')
    pins=plan['fileSha256']
    if acceptance.get('qcReportSha256')!=pins['report'] or acceptance.get('binarySha256')!=pins['binary']:
        raise ValueError('Complete accepted QC identity required')
    if matrix_receipt.get('matrixSha256')!=pins['matrix'] or report.get('matrixSha256')!=pins['matrix'] or report.get('matrixReceiptSha256')!=pins['matrixReceipt'] or report.get('rootPlanSha256')!=pins['qcRootPlan'] or acceptance.get('rootPlanSha256')!=pins['qcRootPlan']:
        raise ValueError('Original QC lineage mismatch')
    if type(root_plan) is not dict or root_plan.get('schema')!='biolens-q1-qc-root-plan/1' or root_plan.get('approvedFor')!='combined-source-qc-only-not-fit':
        raise ValueError('Original root QC approval required')
    for key,pin in [('matrixSha256','matrix'),('matrixReceiptSha256','matrixReceipt'),('matrixVerificationReceiptSha256','matrixVerification')]:
        if root_plan.get(key)!=pins[pin]: raise ValueError('Original root source lineage mismatch')
    if root_plan.get('sourceAcceptanceSha256')!=matrix_receipt.get('rootAcceptanceSha256'):
        raise ValueError('Original intake acceptance mismatch')
    return ids

def verify_authority():
    anchor=AUTHORITY.QC_PROOF_PLAN_SHA256
    if anchor is None: raise ValueError('Independent QC output has no root authority')
    if type(anchor) is not str or not re.fullmatch('[0-9a-f]{64}',anchor): raise ValueError('Strict proof authority hash')
    for path in (PLAN,OUTPUT,*FILES.values()):
        if any(ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400) for ancestor in (path,*path.parents)): raise ValueError('Proof/source reparse path')
    if sha(PLAN)!=anchor: raise ValueError('Changed independent proof plan')
    plan=metadata(PLAN)
    if set(plan)!={'schema','approvedFor','fileSha256','producerSha256'} or plan['schema']!='biolens-q1-qc-proof-root-plan/1' or plan['approvedFor']!='independent-qc-closure-only-not-fit' or set(plan['fileSha256'])!=set(FILES) or set(plan['producerSha256'])!=set(PRODUCERS): raise ValueError('Exact separate proof approval required')
    for key,path in FILES.items():
        if sha(path)!=plan['fileSha256'][key]: raise ValueError('Changed proof source '+key)
    for name in PRODUCERS:
        if sha(HERE/name)!=plan['producerSha256'][name]: raise ValueError('Changed verifier producer')
    return plan

def worker():
    started=time.monotonic()
    if any(os.environ.get(name)!='1' for name in THREADS): raise ValueError('Scoped single-thread worker required')
    plan=verify_authority()
    if OUTPUT.exists(): raise ValueError('Exclusive new proof only; no retry/resume')
    verify_qc_tree(QC)
    report=metadata(FILES['report']); acceptance=metadata(FILES['acceptance']); matrix_receipt=metadata(FILES['matrixReceipt'])
    ids=validate_receipts(report,acceptance,matrix_receipt,metadata(FILES['qcRootPlan']),plan)
    protocol=metadata(FILES['protocol'])
    if protocol.get('approval')!='source-qc-only-not-fit': raise ValueError('Approved prospective protocol required')
    import numpy as np
    matrix=np.load(FILES['matrix'],mmap_mode='r',allow_pickle=False)
    if matrix.shape!=(2782,23770) or matrix.dtype!=np.uint8 or matrix.flags.writeable: raise ValueError('Exact read-only matrix required')
    counts={}
    for i,name in enumerate(ids):
        row=matrix[i]
        if np.any(row>3): raise ValueError('Literal matrix dosage required')
        counts[name]={'called':int(np.count_nonzero(row!=3)),'hets':int(np.count_nonzero(row==1))}
    if counts!=report.get('sampleCounts'): raise ValueError('Independent source call-count mismatch')
    reference_ids=[line.split()[0] for line in FILES['panel'].read_text().splitlines()[1:] if line.strip()]
    if len(reference_ids)!=2504 or sorted('1KG:'+name for name in reference_ids)!=[name for name in ids if name.startswith('1KG:')]: raise ValueError('Original reference identity mismatch')
    helper=load('verify-q1-qc-closure'); parser=load('pedigree-authority')
    edges,concerns=helper.authoritative_relations(FILES['publicMetadata'].read_bytes(),FILES['pedigree'].read_bytes(),reference_ids,[name[5:] for name in ids if name.startswith('SGDP:')],parser)
    footer=load('read-qc-ledger').verify(QC,ids,protocol['config'],matrix_receipt['identitySha256'])
    if footer!=report.get('durableReceipt') or footer!=report.get('independentBinaryVerification'): raise ValueError('Full structural binary receipt mismatch')
    rebuilt=helper.reconstruct(counts,helper.binary_rows(FILES['binary'],ids),edges,concerns)
    for key in rebuilt:
        if rebuilt[key]!=report.get(key): raise ValueError('Independently reconstructed QC mismatch '+key)
    verify_authority()
    verify_qc_tree(QC)
    if time.monotonic()-started>300: raise ValueError('Late independent proof cannot be accepted')
    result={'schema':'biolens-q1-qc-independent-verification/1','binaryVerificationPassed':True,
            'qcReportSha256':plan['fileSha256']['report'],'qcAcceptanceSha256':plan['fileSha256']['acceptance'],
            'binarySha256':plan['fileSha256']['binary'],'rootPlanSha256':plan['fileSha256']['qcRootPlan'],
            'matrixSha256':plan['fileSha256']['matrix'],'sourceAcceptanceSha256':matrix_receipt['rootAcceptanceSha256'],
            'durableReceipt':footer,'processedPairs':3868371,'sampleCount':2782,'markerCount':23770,
            'allSourceComponentsSha256':hashlib.sha256(json.dumps(rebuilt['allSourceComponents'],sort_keys=True,separators=(',',':')).encode()).hexdigest(),
            'proofRootPlanSha256':AUTHORITY.QC_PROOF_PLAN_SHA256,'fitApproved':False,'elapsedSeconds':time.monotonic()-started,
            'scope':'Independent byte/identity/sample-count/graph/retention reconstruction; not independent genotype truth, KING coefficient recomputation or ancestry accuracy'}
    raw=json.dumps(result,separators=(',',':'),allow_nan=False).encode()
    shared=sum(FILES[key].stat().st_size for key in ('matrix','matrixReceipt','matrixVerification'))+sum(path.stat().st_size for path in QC.iterdir() if path.is_file())
    if len(raw)>2000000 or shared+len(raw)>512*1024*1024: raise ValueError('Combined independent proof output budget')
    with OUTPUT.open('xb') as output:
        if output.write(raw)!=len(raw): raise OSError('Short proof output')
        output.flush(); os.fsync(output.fileno())
    return result

if __name__=='__main__':
    if sys.argv[1:]==['--worker']: worker()
    elif sys.argv[1:]==['--verify-only']:
        if AUTHORITY.QC_PROOF_PLAN_SHA256 is None: raise SystemExit('Independent QC output has no root authority')
        env=os.environ.copy()
        for name in THREADS: env[name]='1'
        child=subprocess.Popen([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'--worker'],env=env,shell=False)
        try: code=child.wait(timeout=300)
        except subprocess.TimeoutExpired:
            child.kill(); child.wait(); raise
        raise SystemExit(code)
    else: raise SystemExit('Explicit approved --verify-only stage required')
