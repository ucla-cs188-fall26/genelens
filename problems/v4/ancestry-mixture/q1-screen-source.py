"""Frozen-Q1 intake and label-blind KING generator; no CLI/data launch.

The future process wrapper must enforce a 300s hard kill, six single-thread env
settings restored in finally, exclusive D output and combined512MiB reservation.
Intake/matrix creation and screening remain separate authorization stages.
"""
import hashlib
import importlib.util
import json
import pathlib
import os
import subprocess
import time
import numpy as np

HERE=pathlib.Path(__file__).parent
def module(name,file):
    spec=importlib.util.spec_from_file_location(name,HERE/file)
    result=importlib.util.module_from_spec(spec); spec.loader.exec_module(result)
    return result
protocol=module('q1_protocol','protocol-qc.py')
king=module('q1_king','kinship-screen.py')


def sha(path):
    digest=hashlib.sha256()
    with pathlib.Path(path).open('rb') as source:
        for block in iter(lambda:source.read(1024*1024),b''): digest.update(block)
    return digest.hexdigest()


def verify_intake(contract, expected, config):
    """Authority is exact caller-pinned evidence, not merely a success boolean.

    expected is preapproved, immutable intake metadata provided by parent review.
    Semantic report must bind original raw corpus AND all derived field hashes.
    This helper cannot manufacture that report or infer permission from labels.
    """
    protocol.validate(config)
    if type(contract) is not dict or type(expected) is not dict:
        raise ValueError('Literal pinned intake contracts required')
    keys={'semanticReport','markerOrder','sgdpAuthority','referenceIdentity','arrays'}
    if set(contract)!=keys or set(expected)!=keys: raise ValueError('Incomplete intake authority')
    for key in keys-{'arrays'}:
        if set(contract[key])!={'path','sha256'} or contract[key]['sha256']!=expected[key] or sha(contract[key]['path'])!=expected[key]:
            raise ValueError('Changed source authority '+key)
    if set(contract['arrays'])!={'referenceDosage','PL','AD','PL-mask','AD-mask'} or set(expected['arrays'])!=set(contract['arrays']):
        raise ValueError('Missing source arrays')
    for key,row in contract['arrays'].items():
        if set(row)!={'path','sha256'} or row['sha256']!=expected['arrays'][key] or sha(row['path'])!=row['sha256']:
            raise ValueError('Changed source array '+key)
    semantic=json.loads(pathlib.Path(contract['semanticReport']['path']).read_bytes())
    if semantic.get('completeIndependentSemanticComparison') is not True or semantic.get('allTargetCount')!=23770 or semantic.get('allPublicSampleCount')!=278:
        raise ValueError('Independent semantic comparison is not complete')
    if semantic.get('derivedArraySha256')!={key:expected['arrays'][key] for key in ('PL','AD','PL-mask','AD-mask')}:
        raise ValueError('Semantic proof not bound to caller fields')
    if semantic.get('markerOrderSha256')!=expected['markerOrder'] or semantic.get('publicAuthoritySha256')!=expected['sgdpAuthority']:
        raise ValueError('Semantic target/sample identity mismatch')
    # Actual independent decoder schema has not yet been agreed. Even matching
    # provisional fields must NOT authorize a real matrix constructor.
    raise ValueError('Full independent semantic artifact contract not yet approved')


def caller_dosages(pl,ad,pl_mask,ad_mask):
    """Block-sized original caller fields only; never reads imputed GT/GP."""
    if any(not isinstance(array,np.ndarray) for array in (pl,ad,pl_mask,ad_mask)):
        raise ValueError('Literal typed arrays required')
    pl,ad,pm,am=pl,ad,pl_mask,ad_mask
    if pl.ndim!=3 or pl.shape[-1]!=3 or ad.shape!=pl.shape[:-1]+(2,) or pm.shape!=pl.shape or am.shape!=ad.shape:
        raise ValueError('Exact NumberG/allele/mask dimensions required')
    if pl.dtype!=np.int32 or ad.dtype!=np.int32 or pm.dtype!=np.uint8 or am.dtype!=np.uint8:
        raise ValueError('Exact int32 caller fields and uint8 masks required')
    if np.any(pm>4) or np.any(am>4): raise ValueError('Mask values must be literal0..4')
    ordered=np.sort(pl.astype(np.int64),axis=-1)
    complete=np.all(pm==0,axis=-1)&np.all(am==0,axis=-1)
    valid=np.all(pl>=0,axis=-1)&np.all(ad>=0,axis=-1)
    selected=complete&valid&((ordered[...,1]-ordered[...,0])>=20)&(np.sum(ad.astype(np.int64),axis=-1)>=10)
    result=np.full(pl.shape[:-1],3,dtype=np.uint8)
    result[selected]=np.argmin(pl,axis=-1)[selected]
    return result


def pair_rows(ids,matrix,official_edges=()):
    """Streaming canonical pair census, original23770 denominator, no q fit.

    matrix is read-only mmap sample-major uint8. The caller records all official
    edges in the ledger consumer as well, including excluded vertices.
    """
    if type(ids) is not list or any(type(v) is not str or not v for v in ids) or ids!=sorted(set(ids)) or len(ids)>2782:
        raise ValueError('Stable source-qualified IDs required')
    if matrix.shape!=(len(ids),23770) or matrix.dtype!=np.uint8:
        raise ValueError('Exact original panel uint8 matrix required')
    bits=king.masks(matrix)
    parent=list(range(len(ids))); indices={name:i for i,name in enumerate(ids)}
    def find(i):
        while parent[i]!=i:
            parent[i]=parent[parent[i]]; i=parent[i]
        return i
    edge_count=0
    for a,b in official_edges:
        edge_count+=1
        if edge_count>100000 or a==b or a not in indices or b not in indices: raise ValueError('Foreign/self/overbudget official family edge')
        aa,bb=find(indices[a]),find(indices[b]); parent[max(aa,bb)]=min(aa,bb)
    for i,a in enumerate(ids):
        for j in range(i+1,len(ids)):
            coefficient,common,_=king.pair(bits,i,j,find(i)==find(j))
            ha=(bits[1][i]&bits[0][j]).bit_count()
            hb=(bits[1][j]&bits[0][i]).bit_count()
            if common*10<23770*9 or min(ha,hb)==0: coefficient=None
            yield {'a':a,'b':ids[j],'common':common,'hetA':ha,'hetB':hb,'coefficient':coefficient}


def construct_matrix(destination,token):
    gate=ROOT_GATE
    gate.reverify(token)  # Default unanchored path rejects before source access.
    import gzip
    with gzip.open(gate.FILES['referenceDosage'],'rb') as source:
        raw=source.read(23770*2504+1)
    if len(raw)!=23770*2504: raise ValueError('Exact full reference dosage bytes required')
    reference=np.frombuffer(raw,dtype=np.uint8).reshape(23770,2504)
    rows=[line.split() for line in gate.FILES['referenceSamples'].read_text().splitlines()[1:] if line.strip()]
    ids=[row[0] for row in rows]
    if len(ids)!=2504 or len(set(ids))!=2504: raise ValueError('Exact reference source identities required')
    arrays={name:np.load(gate.FILES[name],mmap_mode='r',allow_pickle=False) for name in ('PL','AD','PL-mask','AD-mask')}
    if len(token.sample_order)!=278: raise ValueError('Exact full public sample dimension required')
    return _construct(destination,reference,arrays['PL'],arrays['AD'],arrays['PL-mask'],arrays['AD-mask'],ids,list(token.sample_order),False,token)


ROOT_GATE=module('authoritative_q1_gate','q1-acceptance-gate.py')


def construct_simulated_matrix(destination,reference,pl,ad,pm,am,reference_ids,sgdp_ids):
    """EXPLICIT SYNTHETIC FIXTURE ONLY, at most four samples; never real intake."""
    return _construct(destination,reference,pl,ad,pm,am,reference_ids,sgdp_ids,True)


def _construct(destination,reference,pl,ad,pm,am,reference_ids,sgdp_ids,simulated,token=None):
    # Low-level entry is not an authority bypass: verify BEFORE path resolution,
    # array validation, creation or any filesystem writes.
    if type(simulated) is not bool: raise ValueError('Explicit fixture mode required')
    if not simulated: ROOT_GATE.reverify(token)
    if type(reference_ids) is not list or type(sgdp_ids) is not list:
        raise ValueError('Literal source identity vectors required')
    if any(type(v) is not str or not v for v in reference_ids+sgdp_ids):
        raise ValueError('Literal nonempty source IDs required')
    if simulated and len(reference_ids)+len(sgdp_ids)>4: raise ValueError('Simulated fixture sample cap exceeded')
    if not simulated and (len(reference_ids)!=2504 or len(sgdp_ids)!=278): raise ValueError('Full source dimensions required')
    if any(not isinstance(array,np.ndarray) for array in (reference,pl,ad,pm,am)):
        raise ValueError('Read-only typed arrays required')
    if any(array.flags.writeable for array in (reference,pl,ad,pm,am)):
        raise ValueError('Source arrays must be read-only')
    if len(reference_ids)!=reference.shape[1] or reference.shape[0]!=23770 or reference.dtype!=np.uint8:
        raise ValueError('Exact reference marker-major uint8 dimensions required')
    if pl.shape!=(23770,len(sgdp_ids),3) or ad.shape!=(23770,len(sgdp_ids),2):
        raise ValueError('Exact SGDP marker/sample order required')
    if pm.shape!=pl.shape or am.shape!=ad.shape or pl.dtype!=np.int32 or ad.dtype!=np.int32 or pm.dtype!=np.uint8 or am.dtype!=np.uint8:
        raise ValueError('Exact mask shapes/field types required before creation')
    ids=['1KG:'+name for name in reference_ids]+['SGDP:'+name for name in sgdp_ids]
    if len(ids)>2782 or len(set(ids))!=len(ids):
        raise ValueError('Unique source IDs required')
    archive=pathlib.Path('D:/BioLens-Verification-Archive').resolve(strict=True)
    destination=pathlib.Path(destination)
    resolved=destination.resolve(strict=False)
    if not destination.is_absolute() or resolved==archive or not resolved.is_relative_to(archive):
        raise ValueError('Exclusive owned D matrix destination required')
    for ancestor in (destination,*destination.parents):
        if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400):
            raise ValueError('Reparse matrix ancestor forbidden')
    # Actual NPY overhead budgeted conservatively before exclusive creation.
    reservation=len(ids)*23770+4096
    if reservation>512*1024*1024: raise ValueError('Combined derived matrix budget exceeded')
    if not simulated: ROOT_GATE.reverify(token)
    resolved.mkdir()
    ordered=sorted(ids); indices={name:i for i,name in enumerate(ordered)}
    path=resolved/'q1-dosage.npy'
    output=np.lib.format.open_memmap(path,mode='w+',dtype=np.uint8,shape=(len(ids),23770))
    try:
        for start in range(0,23770,256):
            stop=min(23770,start+256)
            ref=np.asarray(reference[start:stop])
            if np.any(ref>3): raise ValueError('Malformed reference literal dosage')
            calls=caller_dosages(pl[start:stop],ad[start:stop],pm[start:stop],am[start:stop])
            for i,name in enumerate(reference_ids): output[indices['1KG:'+name],start:stop]=ref[:,i]
            for i,name in enumerate(sgdp_ids): output[indices['SGDP:'+name],start:stop]=calls[:,i]
        output.flush()
        with path.open('r+b') as durable: os.fsync(durable.fileno())
    except Exception as error:
        output.flush()
        with (resolved/'failure.json').open('x') as failure:
            json.dump({'complete':False,'simulatedOnly':simulated,'reason':str(error)},failure)
            failure.flush(); os.fsync(failure.fileno())
        raise
    finally:
        del output
    return {'path':str(path),'sha256':sha(path),'ids':ordered,
            'reservedDerivedBytes':path.stat().st_size,'fitApproved':False,'simulatedOnly':simulated}


def bounded_child(command, seconds=300):
    """Hard watchdog utility; no automatic command or restart is provided.

    Only an explicitly approved direct worker executable may be supplied, not a
    shell launcher spawning descendants. No env mutation leaks to the parent.
    """
    if type(seconds) is not int or not 1<=seconds<=300 or type(command) is not list or not command or any(type(v) is not str for v in command):
        raise ValueError('Explicit bounded direct-worker command required')
    env=os.environ.copy()
    for key in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS',
                'NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS'): env[key]='1'
    worker=subprocess.Popen(command,env=env,shell=False)
    try:
        code=worker.wait(timeout=seconds)
    except subprocess.TimeoutExpired:
        worker.kill(); worker.wait()
        raise ValueError('Hard worker budget exceeded; no retry or acceptance')
    if code!=0: raise ValueError('Worker failed; no retry or acceptance')
    return code
