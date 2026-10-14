"""One bounded offline artifact audit; never decodes native data or fits a model."""
import hashlib
import importlib.util
import json
import pathlib
import subprocess
import sys
import traceback

HERE=pathlib.Path(__file__).resolve().parent
ARCHIVE=pathlib.Path('D:/BioLens-Verification-Archive')
ROOT=ARCHIVE/'ancestry-mixture-independent-semantic-full23770-v1'
OUTPUT=ARCHIVE/'ancestry-mixture-independent-artifact-verification-v1.json'
REPORT_SHA='644d4ea39ce7efa953f61ec0b15098ccf3110ab75e11e7dbf6fef6288578b94e'

def read_pinned(path,expected,limit):
    with path.open('rb') as source: raw=source.read(limit+1)
    if len(raw)>limit or hashlib.sha256(raw).hexdigest()!=expected:
        raise ValueError('Changed bounded audit input: '+path.name)
    return raw

def child():
    if OUTPUT.exists(): raise ValueError('Never overwrite artifact audit evidence')
    result={'artifactVerificationPassed':False,'semanticReportSha256':REPORT_SHA,
            'fitApproved':False,'q1Unblocked':False}
    try:
        report=json.loads(read_pinned(ROOT/'semantic-report.json',REPORT_SHA,2000000))
        pins=json.loads(read_pinned(HERE/'sgdp-full-semantic-source-pins-v1.json',
            '2b4716ac3212ef1ac55801a53708ecd6b4c520d6e182338b487dacf8fc5ba3f8',1000000))
        authority=json.loads(read_pinned(HERE/'sgdp-public-header-authority-v2.json',
            pins['publicAuthoritySha256'],1000000))
        markers=read_pinned(HERE/'../ancestry-reference/runtime-bundle/GRCH37.sites',
            pins['markerOrderSha256'],1000000).decode().splitlines()
        samples=[row['headerSample'] for row in authority['samples']]
        plan=json.loads(read_pinned(ARCHIVE/'ancestry-mixture-sgdp-autosomal-index-header-v1/plan.json',
            pins['originalSelectionPlanSha256'],2000000))
        sources={row['chromosome']:{
            'url':'https://sharehost.hms.harvard.edu/genetics/reich_lab/sgdp/phased_data2021/chr.sgdp.pub.'+row['chromosome']+'.bcf',
            'etag':row['bcfEtag'],'bytes':row['bcfTotalBytes'],'csiSha256':row['csiSha256']}
            for row in plan['chromosomes']}
        producer={
            'producerSourceSha256':'886344a895c8e6b04b74a06d469c34ce51e187ca571d24b94074baf181fb5c7e',
            'pilotDependencySha256':'66ae172f0935cd4700ac3ff26e1d923771f0c7e9ea494e5ba8064220fc833f2d',
            'decoderSourceSha256':'a66d1c8f23d81f65fc2db3a945b5c9ca568ed31596b61dbbf65f411b754472c7',
            'nativeAcquisitionReportSha256':'6cdda53963ac5ed88b51cc51239b3b5db0bdb14da7cc2324ad291ce2d61f6b52',
            'nativeDLLSha256':'172e49a96b76642b398a4b0e012f086adba32c761b7ff9dec9272a88efcd08de'}
        spec=importlib.util.spec_from_file_location('artifact_check',HERE/'verify-full-semantics.py')
        verifier=importlib.util.module_from_spec(spec);spec.loader.exec_module(verifier)
        result.update(verifier.verify(ROOT,report,markers,samples,pins,producer,sources))
        result['verifierSourceSha256']=hashlib.sha256((HERE/'verify-full-semantics.py').read_bytes()).hexdigest()
        result['status']='passed'
    except Exception as error:
        result.update(status='rejected',error=repr(error),traceback=traceback.format_exc()[-20000:])
    raw=json.dumps(result,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
    if len(raw)>1000000: raise ValueError('Audit evidence byte limit')
    with OUTPUT.open('xb') as output:
        if output.write(raw)!=len(raw): raise OSError('Short audit evidence write')
    print(json.dumps(result))
    return 0 if result['artifactVerificationPassed'] else 1

if __name__=='__main__':
    if sys.argv[1:]==['--child']: raise SystemExit(child())
    if sys.argv[1:]: raise ValueError('Fixed audit accepts no caller paths or approval flags')
    if OUTPUT.exists(): raise ValueError('Never repeat or overwrite artifact audit evidence')
    completed=subprocess.run([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'--child'],timeout=300)
    raise SystemExit(completed.returncode)
