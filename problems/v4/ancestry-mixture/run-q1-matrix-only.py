"""Explicit MATRIX-ONLY stage; no QC pair generation, fitting or evaluation.

Import is inert. Root must separately authorize an actual launch. Fixed new
destination and 300s direct-child watchdog prohibit overwrite/retry/resume.
"""
import hashlib
import importlib.util
import json
import os
import pathlib
import shutil
import subprocess
import sys
import time
import math
import re

HERE=pathlib.Path(__file__).resolve().parent
DEST=pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-q1-matrix-v1')
LIMIT=512*1024*1024
SECONDS=300
THREADS=('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS')


def validate_destination(path=DEST):
    if pathlib.Path(path)!=DEST: raise ValueError('Only fixed matrix-v1 destination allowed')
    archive=DEST.parent.resolve(strict=True)
    if DEST.exists() or DEST.resolve(strict=False).parent!=archive: raise ValueError('No existing/escaped matrix destination')
    for ancestor in (DEST,*DEST.parents):
        if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400): raise ValueError('Reparse destination forbidden')
    if shutil.disk_usage(archive).free<LIMIT: raise ValueError('Matrix disk budget unavailable')


def publish(path,value,reserved):
    raw=json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
    if len(raw)>2000000 or type(reserved) is not int or reserved<0 or reserved+len(raw)>LIMIT: raise ValueError('Combined output metadata budget exceeded')
    with path.open('xb') as output:
        if output.write(raw)!=len(raw): raise OSError('Short matrix metadata write')
        output.flush(); os.fsync(output.fileno())
    return len(raw)


def load_source():
    spec=importlib.util.spec_from_file_location('matrix_only_q1',HERE/'q1-screen-source.py')
    module=importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


def validate_receipt(receipt):
    if type(receipt) is not dict or receipt.get('schema')!='biolens-q1-matrix-only/1' or receipt.get('complete') is not True:
        raise ValueError('Complete matrix-only receipt required')
    if receipt.get('shape')!=[2782,23770] or any(type(v) is not int for v in receipt['shape']) or receipt.get('dtype')!='uint8' or type(receipt.get('unknownDosage')) is not int or receipt['unknownDosage']!=3:
        raise ValueError('Exact matrix shape/type identity required')
    if any(receipt.get(key) is not False for key in ('qcStarted','fitApproved','calibrationEvaluated','finalTestEvaluated')):
        raise ValueError('Matrix-only stage must not claim scientific execution')
    ids=receipt.get('sourceQualifiedIds')
    if type(ids) is not list or len(ids)!=2782 or any(type(v) is not str or not v for v in ids) or ids!=sorted(set(ids)):
        raise ValueError('Exact immutable sorted matrix IDs required')
    if sum(name.startswith('1KG:') for name in ids)!=2504 or sum(name.startswith('SGDP:') for name in ids)!=278:
        raise ValueError('Full universe source counts required')
    if receipt.get('identitySha256')!=hashlib.sha256(json.dumps(ids,separators=(',',':')).encode()).hexdigest():
        raise ValueError('Matrix ID hash mismatch')
    counts=receipt.get('dosageCounts')
    if type(counts) is not dict or set(counts)!={'0','1','2','3'} or any(type(v) is not int or v<0 for v in counts.values()) or sum(counts.values())!=2782*23770:
        raise ValueError('Complete literal matrix cell census required')
    if type(receipt.get('matrixBytes')) is not int or not 2782*23770<=receipt['matrixBytes']<=LIMIT:
        raise ValueError('Matrix physical byte budget')
    for key in ('matrixSha256','rootAcceptanceSha256'):
        if type(receipt.get(key)) is not str or not re.fullmatch('[0-9a-f]{64}',receipt[key]): raise ValueError('Pinned matrix/source hash required')
    elapsed=receipt.get('elapsedSeconds')
    if type(elapsed) not in (int,float) or not math.isfinite(elapsed) or not 0<=elapsed<=SECONDS:
        raise ValueError('Literal bounded matrix completion elapsed time')
    return True


def worker():
    started=time.monotonic()
    if any(os.environ.get(name)!='1' for name in THREADS): raise ValueError('Six scoped single-thread settings required')
    validate_destination()
    q1=load_source()
    token=q1.ROOT_GATE.verify_root_acceptance()
    result=q1.construct_matrix(DEST,token)
    if time.monotonic()-started>SECONDS: raise ValueError('Late matrix completion cannot be accepted')
    matrix=q1.np.load(result['path'],mmap_mode='r',allow_pickle=False)
    try:
        if matrix.shape!=(2782,23770) or matrix.dtype!=q1.np.uint8 or matrix.flags.writeable:
            raise ValueError('Exact read-only matrix dimensions/type required')
        # Matrix construction does not select a cohort or inspect CAL/TEST.
        values={str(value):0 for value in range(4)}
        for start in range(0,2782,32):
            block=matrix[start:start+32]
            if q1.np.any(block>3): raise ValueError('Malformed constructed dosage')
            for value in range(4): values[str(value)]+=int(q1.np.count_nonzero(block==value))
    finally:
        del matrix
    if time.monotonic()-started>SECONDS: raise ValueError('Late matrix census cannot be accepted')
    identity=json.dumps(result['ids'],separators=(',',':')).encode()
    receipt={'schema':'biolens-q1-matrix-only/1','complete':True,'shape':[2782,23770],
             'dtype':'uint8','unknownDosage':3,'dosageCounts':values,'sourceQualifiedIds':result['ids'],
             'identitySha256':hashlib.sha256(identity).hexdigest(),'matrixSha256':result['sha256'],
             'matrixBytes':result['reservedDerivedBytes'],'rootAcceptanceSha256':token.acceptance_sha256,
             'sourceFileSha256':dict(token.files),'elapsedSeconds':time.monotonic()-started,
             'producerSourceSha256':{name:q1.sha(HERE/name) for name in ('run-q1-matrix-only.py','q1-screen-source.py','q1-acceptance-gate.py','protocol-qc.py')},
             'qcStarted':False,'fitApproved':False,'calibrationEvaluated':False,'finalTestEvaluated':False}
    # Reverify acceptance and source bytes again before the durable success flag.
    q1.ROOT_GATE.reverify(token)
    if time.monotonic()-started>SECONDS: raise ValueError('Late source reverification cannot be accepted')
    receipt['elapsedSeconds']=time.monotonic()-started
    validate_receipt(receipt)
    publish(DEST/'matrix-receipt.json',receipt,result['reservedDerivedBytes'])
    return receipt


def launch():
    validate_destination()
    env=os.environ.copy()
    for name in THREADS: env[name]='1'
    child=subprocess.Popen([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'--worker'],env=env,shell=False)
    try: code=child.wait(timeout=SECONDS)
    except subprocess.TimeoutExpired:
        child.kill(); child.wait()
        if DEST.exists():
            if (DEST/'matrix-receipt.json').exists():
                # Deadline receipt is an overriding rejection, never delete evidence.
                rejection='rejected-hard-deadline-even-if-child-published'
            else: rejection='rejected-hard-deadline'
            reserved=sum(path.stat().st_size for path in DEST.iterdir() if path.is_file())
            publish(DEST/'parent-rejection.json',{'complete':False,'status':rejection,'seconds':SECONDS},reserved)
        raise ValueError('Hard300s matrix deadline; partials retained, no restart')
    if code!=0: raise ValueError('Matrix worker rejected; partials retained, no restart')
    path=DEST/'matrix-receipt.json'
    if not path.is_file() or path.stat().st_size>2000000 or (DEST/'runner-failure.json').exists() or (DEST/'parent-rejection.json').exists():
        raise ValueError('Missing/contradicted bounded matrix completion receipt')
    receipt=json.loads(path.read_bytes()); validate_receipt(receipt)
    if {item.name for item in DEST.iterdir()}!={'q1-dosage.npy','matrix-receipt.json'}:
        raise ValueError('Unexpected matrix-stage artifact; no acceptance')
    if (DEST/'q1-dosage.npy').stat().st_size!=receipt['matrixBytes'] or sum(item.stat().st_size for item in DEST.iterdir())>LIMIT:
        raise ValueError('Actual combined matrix byte budget mismatch')
    return 0


if __name__=='__main__':
    if sys.argv[1:]==['--worker']:
        try: worker()
        except Exception as error:
            if DEST.exists() and not (DEST/'runner-failure.json').exists():
                reserved=sum(path.stat().st_size for path in DEST.iterdir() if path.is_file())
                publish(DEST/'runner-failure.json',{'complete':False,'error':repr(error)[:20000],'qcStarted':False,'fitApproved':False},reserved)
            raise
    elif sys.argv[1:]==['--run-matrix-only']: raise SystemExit(launch())
    else: raise SystemExit('Explicit --run-matrix-only requires separate root launch authorization')
