"""Fixed metadata author only: no independent proof, genotype parse or fit."""
import hashlib
import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import time

HERE=pathlib.Path(__file__).resolve().parent
ARCHIVE=pathlib.Path('D:/BioLens-Verification-Archive')
OUTPUT=ARCHIVE/'ancestry-mixture-q1-qc-proof-root-plan-v1.json'
FAILURE=ARCHIVE/'ancestry-mixture-q1-qc-proof-plan-rejected-v1.json'
MAX_READ=180*1024*1024
MAX_METADATA=2_000_000
SECONDS=300
THREADS=('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS')
FILE_SHA256={
 'report':'e5129268b275f184f6bad3d3e65fce46322e31ca4ab3095c38f0684c031f514a',
 'acceptance':'8c43885ea0a714007bfe31fc89b3e1cc2da47c5bb7a1d41252f94431c2e7220b',
 'binary':'4262ce6bd749f5465b2f3b42888b11c8578f54031d6676064150b231cef19d53',
 'footer':'d24a46aa85cb5eef64b66e82e367e1adb5e535c00c0a15e8469e22c9b46ef6cb',
 'matrix':'3ad21251793628ad86298d9a7b7ca46b57603dabca68609eb95472b498a27e7a',
 'matrixReceipt':'2251e09808ab2c8c8daccf7add403baa7fdaf89e690a11328cded7ccb701214b',
 'matrixVerification':'468bd14c1b0ea2b08d3ed7f9cb1296734a7f7e6f9fe9a0d436ef71c54896e33d',
 'qcRootPlan':'2339529dc5962a60ce405187b4e718416adad04db641057dbf9bdf91a160aa51',
 'panel':'b4023dc6ee2d62ee89c8d4d347db4d348e65518d66d346574cdae7a4bbd76858',
 'pedigree':'9e6cfba34e94eafb93100ac77e8dd97d9a51cc0164dbe64290d8d0bf437cbc47',
 'publicMetadata':'1e4f0076ddadc57ce9feb252c1f9a782ea9d5ba4e6606627fcd60e9c5bf2ef33',
 'protocol':'6406a23e958bb21199df85f13f390bd5e251141e9ec37fae3466716c4ef69aa4'}
PRODUCER_SHA256={
 'run-independent-qc-proof.py':'42d60dcd25f7910969aca10c9bd12af386e2647fa0ef5b4249b741f2eab2b0ec',
 'verify-q1-qc-closure.py':'8e155bdb9dd6d5b7ea19461ee358fbd48c5d0257e13acb949ea5c08fd9cc131f',
 'read-qc-ledger.py':'35eefed97598922952ef5c9b8876f886ec68916f6224383c253c1032cfdbd938',
 'pedigree-authority.py':'2ee4686056fefd0ad341d5d455fc2310aa118c71df5772bbfd1bbf43d2d71d2a',
 'protocol-qc.py':'d6d74cec34e822fd204ae893365bdec917124c1179c3af7dfec36a20f3f9fe6b'}

def load_runner():
    spec=importlib.util.spec_from_file_location('proof_plan_runner',HERE/'run-independent-qc-proof.py')
    runner=importlib.util.module_from_spec(spec); spec.loader.exec_module(runner)
    return runner

def safe_path(path):
    for ancestor in (path,*path.parents):
        if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400):
            raise ValueError('Reparse proof-plan path forbidden')

class ReadBudget:
    def __init__(self,limit=MAX_READ): self.limit,self.charged=limit,0
    def snapshot(self,path,digest,maximum=MAX_METADATA,hash_only=False,exact_size=None):
        safe_path(path); size=path.stat().st_size
        if size>maximum or exact_size is not None and size!=exact_size: raise ValueError('Pinned source size bound')
        if self.charged+size+1>self.limit: raise ValueError('Combined requested read budget exceeded')
        self.charged+=size+1
        actual=hashlib.sha256(); pieces=[]; remaining=size
        with path.open('rb') as source:
            while remaining:
                block=source.read(min(1048576,remaining))
                if not block: raise ValueError('Truncated pinned snapshot')
                actual.update(block); remaining-=len(block)
                if not hash_only: pieces.append(block)
            if source.read(1): raise ValueError('Growing pinned snapshot')
        if path.stat().st_size!=size or actual.hexdigest()!=digest: raise ValueError('Changed pinned source bytes')
        return size if hash_only else b''.join(pieces)

def plan_document(file_hashes,producer_hashes):
    if type(file_hashes) is not dict or file_hashes!=FILE_SHA256 or type(producer_hashes) is not dict or producer_hashes!=PRODUCER_SHA256:
        raise ValueError('Exact reviewed source and verifier pins required')
    return {'schema':'biolens-q1-qc-proof-root-plan/1','approvedFor':'independent-qc-closure-only-not-fit',
            'fileSha256':dict(file_hashes),'producerSha256':dict(producer_hashes)}

def publish(path,value):
    safe_path(path)
    raw=json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
    if len(raw)>MAX_METADATA: raise ValueError('Proof-plan metadata output bound')
    with path.open('xb') as output:
        if output.write(raw)!=len(raw): raise OSError('Short exclusive proof-plan write')
        output.flush(); os.fsync(output.fileno())
    return hashlib.sha256(raw).hexdigest()

def worker():
    started=time.monotonic()
    if any(os.environ.get(name)!='1' for name in THREADS): raise ValueError('Six child-scoped thread settings required')
    runner=load_runner()
    if runner.AUTHORITY.QC_PROOF_PLAN_SHA256 is not None: raise ValueError('Proof authority must remain unset during metadata authorship')
    for path in (OUTPUT,FAILURE,runner.OUTPUT,ARCHIVE): safe_path(path)
    if OUTPUT.exists() or FAILURE.exists() or runner.OUTPUT.exists() or not ARCHIVE.is_dir(): raise ValueError('Exclusive NEW plan/proof/rejection destinations required')
    budget=ReadBudget()
    if set(runner.FILES)!=set(FILE_SHA256) or set(runner.PRODUCERS)!=set(PRODUCER_SHA256): raise ValueError('Exact reviewed proof contract required')
    for name,digest in PRODUCER_SHA256.items(): budget.snapshot(HERE/name,digest)
    runner.verify_qc_tree(runner.QC)
    documents={}
    for key,path in runner.FILES.items():
        if key in ('binary','matrix'):
            budget.snapshot(path,FILE_SHA256[key],MAX_READ,True,92882744 if key=='binary' else 66128268)
        else:
            raw=budget.snapshot(path,FILE_SHA256[key])
            if key not in ('panel','pedigree','publicMetadata'): documents[key]=json.loads(raw)
    document=plan_document(FILE_SHA256,PRODUCER_SHA256)
    runner.validate_receipts(documents['report'],documents['acceptance'],documents['matrixReceipt'],documents['qcRootPlan'],document)
    footer=documents['footer']
    if footer!=documents['report'].get('durableReceipt') or footer!=documents['report'].get('independentBinaryVerification') or footer.get('sha256')!=FILE_SHA256['binary']:
        raise ValueError('Original accepted binary footer lineage required')
    runner.verify_qc_tree(runner.QC)
    if time.monotonic()-started>SECONDS: raise TimeoutError('Late proof-plan metadata authorship')
    digest=publish(OUTPUT,document)
    print(json.dumps({'status':'metadata-authored-not-independent-proof-executed','planSha256':digest,
                     'chargedSnapshotReadBytes':budget.charged,'elapsedSeconds':time.monotonic()-started,
                     'proofStarted':False,'fitApproved':False,'anchorChanged':False}))
    return document

def main(argv):
    if argv not in (['--author-metadata-only'],['--child','--author-metadata-only']): raise ValueError('Explicit fixed metadata-only stage required')
    if argv[0]=='--child':
        try: worker()
        except Exception as error:
            if not FAILURE.exists(): publish(FAILURE,{'status':'rejected','proofStarted':False,'fitApproved':False,'error':repr(error)[:20000]})
            raise
        return 0
    safe_path(OUTPUT); safe_path(FAILURE)
    if OUTPUT.exists() or FAILURE.exists(): raise ValueError('Never overwrite a plan or rejection')
    env=dict(os.environ)
    for name in THREADS: env[name]='1'
    started=time.monotonic()
    try:
        result=subprocess.run([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'--child','--author-metadata-only'],env=env,timeout=SECONDS)
        if time.monotonic()-started>SECONDS: raise subprocess.TimeoutExpired('late metadata authorship',SECONDS)
    except subprocess.TimeoutExpired:
        if not FAILURE.exists(): publish(FAILURE,{'status':'rejected-hard300s','proofStarted':False,'fitApproved':False,'partialOutputRetained':True})
        raise
    return result.returncode

if __name__=='__main__': raise SystemExit(main(sys.argv[1:]))
