"""Prospective metadata-only seal-plan author. No proof approval yet issued."""
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import subprocess
import sys
import time

HERE=pathlib.Path(__file__).resolve().parent
ARCHIVE=pathlib.Path('D:/BioLens-Verification-Archive')
OUTPUT=ARCHIVE/'ancestry-mixture-cohort-seal-root-plan-v1.json'
FAILURE=ARCHIVE/'ancestry-mixture-cohort-seal-plan-rejected-v1.json'
INDEPENDENT_PROOF_SHA256='1ec2fdf3eee95b5afba6a2ece1bd720e37dbad02263c360814ed97710dcdf3d2'
PROOF_ROOT_PLAN_SHA256='322bce31daa8f942f778fe8253cdd17a63a7877eb0011f212e1721a68c6bcb4c'
FILE_SHA256={
 'qcReport':'e5129268b275f184f6bad3d3e65fce46322e31ca4ab3095c38f0684c031f514a',
 'qcAcceptance':'8c43885ea0a714007bfe31fc89b3e1cc2da47c5bb7a1d41252f94431c2e7220b',
 'referenceSamples':'b4023dc6ee2d62ee89c8d4d347db4d348e65518d66d346574cdae7a4bbd76858',
 'publicAuthority':'03eabce775cf26a8e93c83a5a03c27d8c6c4958768e7ed346b01797ba288bbb1',
 'matrixReceipt':'2251e09808ab2c8c8daccf7add403baa7fdaf89e690a11328cded7ccb701214b',
 'approvedProtocol':'6406a23e958bb21199df85f13f390bd5e251141e9ec37fae3466716c4ef69aa4'}
PRODUCER_SHA256={
 'run-cohort-seal-only.py':'21ac037b2a5d0b0364458122d568b79c6ae7fff516266f56f4987efb85e6f707',
 'cohort-seal-only.py':'1bd5d81f8eb10fb032fdf121b13d41bba35d7f44b1a1dc2d8bf9c51afb8e16f3',
 'protocol-qc.py':'d6d74cec34e822fd204ae893365bdec917124c1179c3af7dfec36a20f3f9fe6b'}
THREADS=('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS')
SECONDS=300
MAX_READ=32*1024*1024
MAX_METADATA=8_000_000
MAX_OUTPUT=2_000_000

def proof_pin():
    if type(INDEPENDENT_PROOF_SHA256) is not str or not re.fullmatch('[0-9a-f]{64}',INDEPENDENT_PROOF_SHA256):
        raise ValueError('Root has not pinned a successful actual independent proof')
    return INDEPENDENT_PROOF_SHA256

def load_runner():
    spec=importlib.util.spec_from_file_location('seal_plan_runner',HERE/'run-cohort-seal-only.py')
    runner=importlib.util.module_from_spec(spec); spec.loader.exec_module(runner)
    return runner

def safe(path):
    for ancestor in (path,*path.parents):
        if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400): raise ValueError('Reparse seal-plan path forbidden')

class ReadBudget:
    def __init__(self,limit=MAX_READ): self.limit,self.charged=limit,0
    def read(self,path,digest):
        safe(path); size=path.stat().st_size
        if size>MAX_METADATA or self.charged+size+1>self.limit: raise ValueError('Metadata requested-read budget exceeded')
        self.charged+=size+1
        with path.open('rb') as source: raw=source.read(size+1)
        if len(raw)!=size or path.stat().st_size!=size or hashlib.sha256(raw).hexdigest()!=digest: raise ValueError('Changed pinned metadata snapshot')
        return raw

def plan_document(files,producers):
    expected={**FILE_SHA256,'binaryVerification':proof_pin()}
    if type(files) is not dict or files!=expected or type(producers) is not dict or producers!=PRODUCER_SHA256: raise ValueError('Exact reviewed metadata/source pins required')
    return {'schema':'biolens-cohort-seal-root-plan/1','approvedFor':'metadata-cohort-seal-only-not-fit',
            'files':dict(files),'producerSha256':dict(producers)}

def validate_metadata(qc,acceptance,proof,matrix,protocol):
    """No partitioning, coefficient recomputation, genotype or model access."""
    if qc.get('schema')!='biolens-q1-combined-source-qc/1' or qc.get('complete') is not True: raise ValueError('Original complete QC metadata required')
    for key,n in [('processedPairs',3868371),('expectedPairs',3868371),('sampleCount',2782),('markerCount',23770)]:
        if type(qc.get(key)) is not int or qc[key]!=n: raise ValueError('Full literal original QC census required')
    if any(qc.get(k) is not False for k in ('fitApproved','partitioned','frequenciesFitted','calibrationEvaluated','finalTestEvaluated')): raise ValueError('QC-only flags required')
    if type(qc.get('unknownPairs')) is not int or not 0<=qc['unknownPairs']<=3868371: raise ValueError('Literal unknown count required')
    if acceptance.get('schema')!='biolens-q1-qc-stage-acceptance/1' or acceptance.get('complete') is not True or acceptance.get('fitApproved') is not False or acceptance.get('qcReportSha256')!=FILE_SHA256['qcReport']: raise ValueError('Original accepted QC required')
    if proof.get('schema')!='biolens-q1-qc-independent-verification/1' or proof.get('binaryVerificationPassed') is not True or proof.get('fitApproved') is not False or proof.get('qcReportSha256')!=FILE_SHA256['qcReport'] or proof.get('qcAcceptanceSha256')!=FILE_SHA256['qcAcceptance'] or proof.get('proofRootPlanSha256')!=PROOF_ROOT_PLAN_SHA256: raise ValueError('Separately accepted original independent proof required')
    for key,n in [('processedPairs',3868371),('sampleCount',2782),('markerCount',23770)]:
        if type(proof.get(key)) is not int or proof[key]!=n: raise ValueError('Full literal independent proof census required')
    elapsed=proof.get('elapsedSeconds')
    if type(elapsed) not in (int,float) or not 0<=elapsed<=300: raise ValueError('Bounded independent proof required')
    if proof.get('durableReceipt')!=qc.get('durableReceipt') or proof.get('binarySha256')!=acceptance.get('binarySha256') or proof.get('binarySha256')!=qc.get('durableReceipt',{}).get('sha256'): raise ValueError('Independent durable byte identity mismatch')
    if proof.get('rootPlanSha256')!=qc.get('rootPlanSha256') or proof.get('rootPlanSha256')!=acceptance.get('rootPlanSha256') or proof.get('matrixSha256')!=matrix.get('matrixSha256') or proof.get('sourceAcceptanceSha256')!=matrix.get('rootAcceptanceSha256'): raise ValueError('Independent QC/source lineage mismatch')
    components=qc.get('allSourceComponents')
    ids=matrix.get('sourceQualifiedIds')
    if matrix.get('schema')!='biolens-q1-matrix-only/1' or matrix.get('complete') is not True: raise ValueError('Original complete matrix receipt required')
    if type(ids) is not list or len(ids)!=2782 or any(type(n) is not str or not n for n in ids) or ids!=sorted(set(ids)): raise ValueError('Original full source identities required')
    if sum(n.startswith('1KG:') for n in ids)!=2504 or sum(n.startswith('SGDP:') for n in ids)!=278: raise ValueError('Original complete two-source identity census required')
    if type(components) is not list or any(type(g) is not list or not g or any(type(n) is not str for n in g) for g in components): raise ValueError('Literal full-source components required')
    flat=[n for g in components for n in g]
    if sorted(flat)!=ids: raise ValueError('Full components must preserve every source vertex exactly once')
    retained=qc.get('retained')
    if type(retained) is not list or any(type(n) is not str for n in retained) or retained!=sorted(set(retained)) or not set(retained)<=set(ids): raise ValueError('Exact unmodified retained sample metadata required')
    digest=hashlib.sha256(json.dumps(components,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    if proof.get('allSourceComponentsSha256')!=digest: raise ValueError('Independent full-source graph identity required')
    if protocol.get('schema')!='biolens-approved-native-source-protocol/1' or protocol.get('approval')!='source-qc-only-not-fit' or protocol.get('config',{}).get('minimumGroups')!={'train':10,'cal':3,'test':3}: raise ValueError('Original prospective 10/3/3 protocol required')
    return True

def publish(path,value):
    safe(path); raw=json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
    if len(raw)>MAX_OUTPUT: raise ValueError('Seal plan output bound')
    with path.open('xb') as output:
        if output.write(raw)!=len(raw): raise OSError('Short exclusive seal-plan write')
        output.flush(); os.fsync(output.fileno())
    return hashlib.sha256(raw).hexdigest()

def worker():
    proof_pin()  # No archive or source-loader IO before separate actual proof pin.
    started=time.monotonic()
    if any(os.environ.get(n)!='1' for n in THREADS): raise ValueError('Six scoped thread settings required')
    runner=load_runner()
    if runner.AUTHORITY.COHORT_PLAN_SHA256 is not None: raise ValueError('Cohort seal authority must remain unset during metadata authorship')
    for path in (OUTPUT,FAILURE,runner.DEST,ARCHIVE): safe(path)
    if OUTPUT.exists() or FAILURE.exists() or runner.DEST.exists() or not ARCHIVE.is_dir(): raise ValueError('Exclusive NEW seal-plan destinations required')
    budget=ReadBudget(); files={**FILE_SHA256,'binaryVerification':proof_pin()}
    if set(runner.FILES)!=set(files) or set(runner.PRODUCERS)!=set(PRODUCER_SHA256): raise ValueError('Exact reviewed seal contract required')
    for name,digest in PRODUCER_SHA256.items(): budget.read(HERE/name,digest)
    raw={key:budget.read(path,files[key]) for key,path in runner.FILES.items()}
    validate_metadata(*(json.loads(raw[key]) for key in ('qcReport','qcAcceptance','binaryVerification','matrixReceipt','approvedProtocol')))
    document=plan_document(files,PRODUCER_SHA256)
    if time.monotonic()-started>SECONDS: raise TimeoutError('Late metadata authorship')
    digest=publish(OUTPUT,document)
    print(json.dumps({'status':'metadata-authored-not-cohort-sealed','planSha256':digest,'chargedSnapshotReadBytes':budget.charged,
                     'elapsedSeconds':time.monotonic()-started,'cohortSealed':False,'genotypesRead':False,'fitApproved':False,'anchorChanged':False}))
    return document

def main(argv):
    proof_pin()  # Deny before any filesystem operation, spawn or output.
    if argv not in (['--author-metadata-only'],['--child','--author-metadata-only']): raise ValueError('Explicit fixed metadata-only stage required')
    if argv[0]=='--child':
        try: worker()
        except Exception as error:
            if not FAILURE.exists(): publish(FAILURE,{'status':'rejected','cohortSealed':False,'fitApproved':False,'error':repr(error)[:20000]})
            raise
        return 0
    safe(OUTPUT); safe(FAILURE)
    if OUTPUT.exists() or FAILURE.exists(): raise ValueError('Never overwrite seal plan or rejection')
    env=dict(os.environ)
    for name in THREADS: env[name]='1'
    started=time.monotonic()
    try:
        result=subprocess.run([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'--child','--author-metadata-only'],env=env,timeout=SECONDS)
        if time.monotonic()-started>SECONDS: raise subprocess.TimeoutExpired('late metadata author',SECONDS)
    except subprocess.TimeoutExpired:
        if not FAILURE.exists(): publish(FAILURE,{'status':'rejected-hard300s','cohortSealed':False,'fitApproved':False,'partialOutputRetained':True})
        raise
    return result.returncode

if __name__=='__main__': raise SystemExit(main(sys.argv[1:]))
