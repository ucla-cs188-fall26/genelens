"""Future fixed-authority metadata-only seal stage. Missing anchor blocks IO."""
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import sys
import subprocess
import time
import secrets

HERE=pathlib.Path(__file__).parent
ARCHIVE=pathlib.Path('D:/BioLens-Verification-Archive')
PLAN=ARCHIVE/'ancestry-mixture-cohort-seal-root-plan-v1.json'
DEST=ARCHIVE/'ancestry-mixture-cohort-seal-v1'
spec=importlib.util.spec_from_file_location('cohort_authority',HERE/'cohort-seal-root-authority.py')
AUTHORITY=importlib.util.module_from_spec(spec); spec.loader.exec_module(AUTHORITY)
PRODUCERS=('run-cohort-seal-only.py','cohort-seal-only.py','protocol-qc.py')
SECONDS=300
THREADS=('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS')
OUTPUT_OWNED=False
FILES={'qcReport':ARCHIVE/'ancestry-mixture-q1-qc-v1'/'qc-report.json',
       'qcAcceptance':ARCHIVE/'ancestry-mixture-q1-qc-v1'/'qc-acceptance.json',
       'binaryVerification':ARCHIVE/'ancestry-mixture-q1-qc-independent-verification-v1.json',
       'referenceSamples':ARCHIVE/'ancestry-reference-1d340cd3'/'samples.panel',
       'publicAuthority':HERE/'sgdp-public-header-authority-v2.json',
       'matrixReceipt':ARCHIVE/'ancestry-mixture-q1-matrix-v1'/'matrix-receipt.json',
       'approvedProtocol':HERE/'approved-native-source-protocol-v1.json'}


def bounded(path):
    if path.stat().st_size>8000000: raise ValueError('Bounded metadata-only input required')
    with path.open('rb') as source: raw=source.read(8000001)
    if len(raw)>8000000: raise ValueError('Metadata bound')
    return raw


def verify_plan():
    anchor=AUTHORITY.COHORT_PLAN_SHA256
    if anchor is None: raise ValueError('Cohort seal has no independent root approval')
    if type(anchor) is not str or not re.fullmatch('[0-9a-f]{64}',anchor): raise ValueError('Exact authority hash required')
    for path in (PLAN,*FILES.values()):
        if any(ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400) for ancestor in (path,*path.parents)): raise ValueError('Reparse metadata forbidden')
    raw=bounded(PLAN)
    if hashlib.sha256(raw).hexdigest()!=anchor: raise ValueError('Changed seal authority')
    plan=json.loads(raw)
    if set(plan)!={'schema','approvedFor','files','producerSha256'} or plan['schema']!='biolens-cohort-seal-root-plan/1' or plan['approvedFor']!='metadata-cohort-seal-only-not-fit' or set(plan['files'])!=set(FILES): raise ValueError('Exact seal-only approval required')
    if set(plan['producerSha256'])!=set(PRODUCERS): raise ValueError('Stable producer pins required')
    for name in PRODUCERS:
        if hashlib.sha256((HERE/name).read_bytes()).hexdigest()!=plan['producerSha256'][name]: raise ValueError('Changed seal producer')
    values={}
    for key,path in FILES.items():
        raw=bounded(path)
        if hashlib.sha256(raw).hexdigest()!=plan['files'][key]: raise ValueError('Changed accepted metadata '+key)
        values[key]=raw
    return plan,values


def run():
    global OUTPUT_OWNED
    started=time.monotonic()
    if any(os.environ.get(name)!='1' for name in THREADS): raise ValueError('Six scoped worker thread settings required')
    nonce=os.environ.get('BIOLENS_COHORT_RUN_NONCE')
    if type(nonce) is not str or not re.fullmatch('[0-9a-f]{32}',nonce): raise ValueError('Explicit parent run ownership nonce required')
    plan,raw=verify_plan()
    if DEST.exists() or DEST.resolve(strict=False).parent!=ARCHIVE.resolve(strict=True): raise ValueError('Exclusive owned seal destination required')
    for path in (DEST,*DEST.parents):
        if path.exists() and (path.is_symlink() or getattr(path.stat(),'st_file_attributes',0)&0x400): raise ValueError('Reparse output forbidden')
    import shutil
    if shutil.disk_usage(ARCHIVE).free<8000000: raise ValueError('Seal disk budget unavailable')
    DEST.mkdir(); OUTPUT_OWNED=True
    start_receipt=json.dumps({'stage':'cohort-seal-only','rootPlanSha256':AUTHORITY.COHORT_PLAN_SHA256,
                              'childPid':os.getpid(),'runNonce':nonce},separators=(',',':')).encode()
    with (DEST/'stage-start.json').open('xb') as output:
        if output.write(start_receipt)!=len(start_receipt): raise OSError('Short stage ownership receipt')
        output.flush(); os.fsync(output.fileno())
    qc=json.loads(raw['qcReport']); acceptance=json.loads(raw['qcAcceptance']); proof=json.loads(raw['binaryVerification'])
    if qc.get('complete') is not True or qc.get('processedPairs')!=3868371 or type(qc.get('processedPairs')) is not int:
        raise ValueError('Complete full-source QC required')
    if any(qc.get(key) is not False for key in ('fitApproved','partitioned','frequenciesFitted','calibrationEvaluated','finalTestEvaluated')) or type(qc.get('unknownPairs')) is not int or not 0<=qc['unknownPairs']<=3868371 or type(qc.get('markerCount')) is not int or qc['markerCount']!=23770 or type(qc.get('sampleCount')) is not int or qc['sampleCount']!=2782:
        raise ValueError('Literal complete QC-only scope required')
    if type(qc.get('sampleCounts')) is not dict or len(qc['sampleCounts'])!=2782:
        raise ValueError('Full literal sample QC counts required')
    for counts in qc['sampleCounts'].values():
        if type(counts) is not dict or set(counts)!={'called','hets'} or any(type(v) is not int for v in counts.values()) or not 0<=counts['hets']<=counts['called']<=23770: raise ValueError('Impossible literal QC counts')
    if acceptance.get('schema')!='biolens-q1-qc-stage-acceptance/1' or acceptance.get('complete') is not True or acceptance.get('fitApproved') is not False or acceptance.get('qcReportSha256')!=plan['files']['qcReport'] or proof.get('schema')!='biolens-q1-qc-independent-verification/1' or proof.get('binaryVerificationPassed') is not True or proof.get('qcReportSha256')!=plan['files']['qcReport'] or proof.get('qcAcceptanceSha256')!=plan['files']['qcAcceptance']:
        raise ValueError('Independent accepted QC provenance required')
    if proof.get('durableReceipt')!=qc.get('durableReceipt'): raise ValueError('Full binary proof identity mismatch')
    matrix=json.loads(raw['matrixReceipt']); authority=json.loads(raw['publicAuthority']); protocol=json.loads(raw['approvedProtocol'])
    for key,value in [('processedPairs',3868371),('sampleCount',2782),('markerCount',23770)]:
        if type(proof.get(key)) is not int or proof[key]!=value: raise ValueError('Full literal independent QC census required')
    if proof.get('binarySha256')!=qc['durableReceipt'].get('sha256') or proof.get('binarySha256')!=acceptance.get('binarySha256') or proof.get('rootPlanSha256')!=qc.get('rootPlanSha256') or proof.get('rootPlanSha256')!=acceptance.get('rootPlanSha256') or proof.get('matrixSha256')!=matrix.get('matrixSha256') or proof.get('sourceAcceptanceSha256')!=matrix.get('rootAcceptanceSha256') or proof.get('fitApproved') is not False:
        raise ValueError('Independent original QC/source lineage mismatch')
    component_hash=hashlib.sha256(json.dumps(qc.get('allSourceComponents'),sort_keys=True,separators=(',',':')).encode()).hexdigest()
    if proof.get('allSourceComponentsSha256')!=component_hash: raise ValueError('Independent full-component identity required')
    if protocol.get('approval')!='source-qc-only-not-fit': raise ValueError('Prospective approved protocol required')
    samples={}
    for line in raw['referenceSamples'].decode('ascii').splitlines()[1:]:
        if not line.strip(): continue
        row=line.split()
        if len(row)<3 or '1KG:'+row[0] in samples: raise ValueError('Exact reference metadata identities required')
        samples['1KG:'+row[0]]={'source':'1KG','population':row[1],'group':row[2],'region':'not-applicable'}
    if len(samples)!=2504: raise ValueError('Full reference metadata scope required')
    for row in authority['samples']:
        name='SGDP:'+row['headerSample']
        if row.get('permission')!='FullyPublic/X' or name in samples: raise ValueError('Explicit public identity required')
        samples[name]={'source':'SGDP','population':row['population'],'group':'geography-not-pure-ancestry','region':row['region']}
    if len(samples)!=2782 or sorted(samples)!=matrix.get('sourceQualifiedIds') or set(qc.get('sampleCounts',{}))!=set(samples): raise ValueError('Exact source-qualified full QC identity join required')
    spec=importlib.util.spec_from_file_location('sealed_cohort',HERE/'cohort-seal-only.py')
    helper=importlib.util.module_from_spec(spec); spec.loader.exec_module(helper)
    result=helper.seal(samples,qc['allSourceComponents'],qc['retained'],protocol['config'])
    result.update(schema='biolens-cohort-seal-only/1',complete=True,rootPlanSha256=AUTHORITY.COHORT_PLAN_SHA256,metadataSha256=plan['files'],producerSha256=plan['producerSha256'])
    encoded=json.dumps(result,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
    if len(encoded)+len(start_receipt)>8000000: raise ValueError('Cohort seal combined output bound')
    verify_plan()  # Recheck every pinned metadata byte before durable publication.
    if time.monotonic()-started>SECONDS: raise ValueError('Late metadata seal rejected')
    with (DEST/'cohort-seal.json').open('xb') as output:
        if output.write(encoded)!=len(encoded): raise OSError('Short seal write')
        output.flush(); os.fsync(output.fileno())
    return result


def launch():
    global OUTPUT_OWNED
    if AUTHORITY.COHORT_PLAN_SHA256 is None: raise ValueError('Cohort seal has no independent root approval')
    if DEST.exists(): raise ValueError('Preexisting destination cannot be touched')
    env=os.environ.copy()
    for name in THREADS: env[name]='1'
    nonce=secrets.token_hex(16); env['BIOLENS_COHORT_RUN_NONCE']=nonce
    child=subprocess.Popen([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'--worker'],env=env,shell=False)
    try: code=child.wait(timeout=SECONDS)
    except subprocess.TimeoutExpired:
        child.kill(); child.wait()
        marker=DEST/'stage-start.json'
        if marker.is_file() and json.loads(bounded(marker))=={'stage':'cohort-seal-only','rootPlanSha256':AUTHORITY.COHORT_PLAN_SHA256,'childPid':child.pid,'runNonce':nonce}: OUTPUT_OWNED=True
        reject('external-deadline.json','Hard300s seal deadline; partials retained')
        raise
    if code!=0: raise ValueError('Seal child rejected; no restart')
    if not (DEST/'cohort-seal.json').is_file() or {path.name for path in DEST.iterdir()}!={'cohort-seal.json','stage-start.json'}: raise ValueError('Missing/contradicted seal footer')
    result=json.loads(bounded(DEST/'cohort-seal.json'))
    if result.get('complete') is not True or result.get('rootPlanSha256')!=AUTHORITY.COHORT_PLAN_SHA256 or any(result.get(key) is not False for key in ('fitApproved','genotypesRead','calibrationEvaluated','finalTestEvaluated')): raise ValueError('Invalid seal completion')


def reject(name,message):
    if OUTPUT_OWNED and DEST.exists():
        raw=json.dumps({'complete':False,'fitApproved':False,'error':message[:20000]},separators=(',',':')).encode()
        if sum(path.stat().st_size for path in DEST.iterdir() if path.is_file())+len(raw)>8000000: raise ValueError('Rejection budget exceeded; no acceptance')
        with (DEST/name).open('xb') as output:
            if output.write(raw)!=len(raw): raise OSError('Short failure receipt')
            output.flush(); os.fsync(output.fileno())


if __name__=='__main__':
    if sys.argv[1:]==['--worker']:
        try: run()
        except Exception as error:
            reject('seal-rejected.json',repr(error)); raise
    elif sys.argv[1:]==['--seal-only']: launch()
    else: raise SystemExit('Explicit root-authorized --seal-only stage required')
