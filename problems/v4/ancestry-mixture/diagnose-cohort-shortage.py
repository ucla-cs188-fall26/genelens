"""Prospective metadata-only failed-seal diagnosis. Never creates a seal."""
import collections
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
FAILED=ARCHIVE/'ancestry-mixture-cohort-seal-v1'
OUTPUT=ARCHIVE/'ancestry-mixture-cohort-shortage-diagnostic-v1.json'
REJECTION=ARCHIVE/'ancestry-mixture-cohort-shortage-diagnostic-rejected-v1.json'
DIAGNOSTIC_APPROVAL='failed-seal-metadata-diagnostic-only'
SECONDS=30
MAX_READ=16*1024*1024
MAX_OUTPUT=2_000_000
THREADS=('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS')
FILES={
 'qcReport':(ARCHIVE/'ancestry-mixture-q1-qc-v1'/'qc-report.json','e5129268b275f184f6bad3d3e65fce46322e31ca4ab3095c38f0684c031f514a'),
 'qcAcceptance':(ARCHIVE/'ancestry-mixture-q1-qc-v1'/'qc-acceptance.json','8c43885ea0a714007bfe31fc89b3e1cc2da47c5bb7a1d41252f94431c2e7220b'),
 'qcProof':(ARCHIVE/'ancestry-mixture-q1-qc-independent-verification-v1.json','1ec2fdf3eee95b5afba6a2ece1bd720e37dbad02263c360814ed97710dcdf3d2'),
 'referenceSamples':(ARCHIVE/'ancestry-reference-1d340cd3'/'samples.panel','b4023dc6ee2d62ee89c8d4d347db4d348e65518d66d346574cdae7a4bbd76858'),
 'publicAuthority':(HERE/'sgdp-public-header-authority-v2.json','03eabce775cf26a8e93c83a5a03c27d8c6c4958768e7ed346b01797ba288bbb1'),
 'protocol':(HERE/'approved-native-source-protocol-v1.json','6406a23e958bb21199df85f13f390bd5e251141e9ec37fae3466716c4ef69aa4'),
 'cohortPlan':(ARCHIVE/'ancestry-mixture-cohort-seal-root-plan-v1.json','857d4c31cbf2425d5a82598f415565944b668a9bffe347b23e8f0056d1401ff3'),
 'failedStart':(FAILED/'stage-start.json','ea40eca1db9ab864e281d5ca2bcb2f24459f139f8a44eb0c682d7ed0297f7307'),
 'failedSeal':(FAILED/'seal-rejected.json','229e086538053e4bf48ec6f28681b4241c909d8b8621e4598e1ad3d1dbf06e26')}
SOURCES={'cohort-seal-only.py':'1bd5d81f8eb10fb032fdf121b13d41bba35d7f44b1a1dc2d8bf9c51afb8e16f3',
         'protocol-qc.py':'d6d74cec34e822fd204ae893365bdec917124c1179c3af7dfec36a20f3f9fe6b'}

def approved():
    if DIAGNOSTIC_APPROVAL!='failed-seal-metadata-diagnostic-only': raise ValueError('Root has not approved actual metadata diagnostic')

def load_cohort():
    spec=importlib.util.spec_from_file_location('shortage_original_cohort',HERE/'cohort-seal-only.py')
    module=importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module

def diagnose(samples,components,retained,exclusions,config,cohort):
    """Exact original assignment, but report failure instead of issuing a seal."""
    cohort.protocol.validate(config)
    if type(samples) is not dict or len(samples)>2782 or any(type(n) is not str or not n for n in samples): raise ValueError('Bounded original metadata identities required')
    if type(components) is not list or any(type(g) is not list or not g or any(type(n) is not str for n in g) for g in components): raise ValueError('Literal full original graph required')
    flat=[n for g in components for n in g]
    if sorted(flat)!=sorted(samples): raise ValueError('All original vertices including bridges required exactly once')
    if type(retained) is not list or any(type(n) is not str for n in retained) or len(set(retained))!=len(retained) or not set(retained)<=set(samples): raise ValueError('Exact original retained identities required')
    for name,row in samples.items():
        if type(row) is not dict or set(row)!={'source','group','population','region'} or any(type(v) is not str or not v for v in row.values()) or row['source'] not in ('1KG','SGDP') or not name.startswith(row['source']+':'): raise ValueError('Exact literal source metadata required')
    reasons=collections.defaultdict(list)
    if type(exclusions) is not list: raise ValueError('Original exclusion records required')
    for row in exclusions:
        if type(row) is not dict or row.get('sample') not in samples or type(row.get('reason')) is not str: raise ValueError('Literal original exclusion provenance required')
        reasons[row['sample']].append(row)
    eligible=set(retained)&{n for n,row in samples.items() if cohort.basis(row)}
    populations=sorted({samples[n]['population'] for n in eligible})
    total={p:sum(samples[n]['population']==p for n in eligible) for p in populations}
    count={p:[0,0,0] for p in populations}; keys=('train','cal','test'); fractions=(.7,.15,.15)
    selected={k:[] for k in keys}; assigned={k:[] for k in keys}
    usable=[sorted(g) for g in components if set(g)&eligible]
    ordered=sorted(usable,key=lambda g:hashlib.sha256((str(config['seed'])+':'+','.join(g)).encode()).digest())
    for group in ordered:
        members=[n for n in group if n in eligible]
        weights={p:sum(samples[n]['population']==p for n in members) for p in populations}
        costs=[sum(weights[p]*count[p][i]/(fractions[i]*total[p]) for p in populations) for i in range(3)]
        i=min(range(3),key=lambda index:(costs[index],index))
        selected[keys[i]].append(min(members)); assigned[keys[i]].append(group)
        for p in populations: count[p][i]+=weights[p]
    counts={k:{g:sum(cohort.basis(samples[n])==g for n in selected[k]) for g in cohort.GROUPS} for k in keys}
    shortages=[{'partition':k,'basis':g,'observed':counts[k][g],'required':config['minimumGroups'][k],
                'shortfall':config['minimumGroups'][k]-counts[k][g]} for k in keys for g in cohort.GROUPS if counts[k][g]<config['minimumGroups'][k]]
    native={n for n,row in samples.items() if row['source']=='SGDP' and row['region']=='America'}
    assigned_by_component={tuple(g):(k,min(set(g)&eligible)) for k in keys for g in assigned[k]}
    native_components=[]
    for group in sorted((sorted(g) for g in components if set(g)&native),key=lambda g:g[0]):
        assignment=assigned_by_component.get(tuple(group))
        native_components.append({'allMembers':group,'nativeMembers':sorted(set(group)&native),
                                  'retainedEligibleMembers':sorted(set(group)&eligible),'partition':assignment[0] if assignment else None,
                                  'selectedRepresentative':assignment[1] if assignment else None,
                                  'representativeBasis':cohort.basis(samples[assignment[1]]) if assignment else None})
    available={g:{'originalIndividuals':sum(cohort.basis(row)==g for row in samples.values()),
                  'retainedIndividuals':sum(cohort.basis(samples[n])==g for n in retained),
                  'eligibleBearingComponents':sum(any(n in eligible and cohort.basis(samples[n])==g for n in group) for group in components),
                  'selectedRepresentatives':sum(counts[k][g] for k in keys)} for g in cohort.GROUPS}
    return {'diagnosticOnly':True,'acceptedSeal':False,'assignmentChanged':False,'seed':config['seed'],
            'counts':counts,'minimumGroups':dict(config['minimumGroups']),'shortages':shortages,'availableByBasis':available,
            'originalAssignmentForDiagnosisOnly':{'representatives':{k:sorted(v) for k,v in selected.items()},'fullComponents':assigned},
            'nativeMetadataScope':'modern SGDP America geography, not pure ancestry',
            'nativeIndividuals':[{'sample':n,'population':samples[n]['population'],'retained':n in retained,'exclusions':reasons[n]} for n in sorted(native)],
            'nativePopulationTotals':dict(sorted(collections.Counter(samples[n]['population'] for n in native).items())),
            'nativeRetainedPopulationTotals':dict(sorted(collections.Counter(samples[n]['population'] for n in native&set(retained)).items())),
            'nativeBearingComponents':native_components,'genotypesRead':False,'fitApproved':False,
            'calibrationEvaluated':False,'finalTestEvaluated':False}

def safe(path):
    for ancestor in (path,*path.parents):
        if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400): raise ValueError('Reparse diagnostic path forbidden')

class ReadBudget:
    def __init__(self,limit=MAX_READ): self.limit,self.charged=limit,0
    def read(self,path,expected):
        safe(path); size=path.stat().st_size
        if size>8_000_000 or self.charged+size+1>self.limit: raise ValueError('Metadata requested-read budget exceeded')
        self.charged+=size+1
        with path.open('rb') as source: raw=source.read(size+1)
        if len(raw)!=size or path.stat().st_size!=size or hashlib.sha256(raw).hexdigest()!=expected: raise ValueError('Changed original metadata snapshot')
        return raw

def publish(path,value):
    safe(path); raw=json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
    if len(raw)>MAX_OUTPUT: raise ValueError('Diagnostic output bound')
    with path.open('xb') as output:
        if output.write(raw)!=len(raw): raise OSError('Short diagnostic write')
        output.flush(); os.fsync(output.fileno())
    return hashlib.sha256(raw).hexdigest()

def worker():
    approved(); started=time.monotonic()
    if any(os.environ.get(n)!='1' for n in THREADS): raise ValueError('Six scoped diagnostic thread settings required')
    for p in (OUTPUT,REJECTION,ARCHIVE,FAILED): safe(p)
    if OUTPUT.exists() or REJECTION.exists() or not ARCHIVE.is_dir(): raise ValueError('Exclusive new diagnostic output required')
    if {p.name for p in FAILED.iterdir()}!={'stage-start.json','seal-rejected.json'}: raise ValueError('Exact failed seal tree without success required')
    budget=ReadBudget()
    for name,pin in SOURCES.items(): budget.read(HERE/name,pin)
    raw={k:budget.read(p,pin) for k,(p,pin) in FILES.items()}
    qc=json.loads(raw['qcReport']); acceptance=json.loads(raw['qcAcceptance']); proof=json.loads(raw['qcProof']); plan=json.loads(raw['cohortPlan'])
    start=json.loads(raw['failedStart']); failure=json.loads(raw['failedSeal']); protocol=json.loads(raw['protocol'])
    if start.get('rootPlanSha256')!=FILES['cohortPlan'][1] or failure.get('complete') is not False or failure.get('fitApproved') is not False or 'Insufficient independent basis components' not in failure.get('error',''): raise ValueError('Exact original failed seal lineage required')
    if qc.get('complete') is not True or type(qc.get('processedPairs')) is not int or qc['processedPairs']!=3868371 or acceptance.get('complete') is not True or acceptance.get('qcReportSha256')!=FILES['qcReport'][1] or proof.get('binaryVerificationPassed') is not True or proof.get('qcReportSha256')!=FILES['qcReport'][1] or proof.get('qcAcceptanceSha256')!=FILES['qcAcceptance'][1] or proof.get('fitApproved') is not False: raise ValueError('Original accepted full QC and independent proof required')
    for old,new in [('qcReport','qcReport'),('qcAcceptance','qcAcceptance'),('binaryVerification','qcProof'),('referenceSamples','referenceSamples'),('publicAuthority','publicAuthority'),('approvedProtocol','protocol')]:
        if plan.get('files',{}).get(old)!=FILES[new][1]: raise ValueError('Original unchanged failed cohort source pins required')
    if protocol.get('approval')!='source-qc-only-not-fit': raise ValueError('Original prospective protocol required')
    samples={}
    for line in raw['referenceSamples'].decode('ascii').splitlines()[1:]:
        if not line.strip(): continue
        row=line.split()
        if len(row)<3 or '1KG:'+row[0] in samples: raise ValueError('Unique reference metadata required')
        samples['1KG:'+row[0]]={'source':'1KG','population':row[1],'group':row[2],'region':'not-applicable'}
    if len(samples)!=2504: raise ValueError('All original reference metadata required')
    for row in json.loads(raw['publicAuthority'])['samples']:
        name='SGDP:'+row['headerSample']
        if row.get('permission')!='FullyPublic/X' or name in samples: raise ValueError('Explicit unique public SGDP identity required')
        samples[name]={'source':'SGDP','population':row['population'],'group':'geography-not-pure-ancestry','region':row['region']}
    if len(samples)!=2782: raise ValueError('All 2782 original metadata identities required')
    result=diagnose(samples,qc['allSourceComponents'],qc['retained'],qc['exclusions'],protocol['config'],load_cohort())
    if not result['shortages']: raise ValueError('Diagnostic contradicts frozen failed seal; no successful seal issued')
    result.update(schema='biolens-failed-cohort-diagnostic/1',sourceSha256={k:v[1] for k,v in FILES.items()},chargedSnapshotReadBytes=budget.charged,
                  elapsedSecondsBeforePublication=time.monotonic()-started)
    if time.monotonic()-started>SECONDS: raise TimeoutError('Late diagnostic rejected')
    digest=publish(OUTPUT,result)
    if time.monotonic()-started>SECONDS: raise TimeoutError('Durable diagnostic deadline exceeded')
    print(json.dumps({'diagnosticSha256':digest,'diagnosticOnly':True,'acceptedSeal':False,'fitApproved':False,'elapsedSecondsThroughDurableOutput':time.monotonic()-started}))
    return result

def main(argv):
    approved()  # Refuse before filesystem IO, spawn or output unless root approves.
    if argv not in (['--diagnose-only'],['--child','--diagnose-only']): raise ValueError('Fixed diagnostic-only stage required')
    if argv[0]=='--child':
        try: worker()
        except Exception as error:
            if not REJECTION.exists(): publish(REJECTION,{'diagnosticOnly':True,'acceptedSeal':False,'fitApproved':False,'error':repr(error)[:20000]})
            raise
        return 0
    safe(OUTPUT); safe(REJECTION)
    if OUTPUT.exists() or REJECTION.exists(): raise ValueError('Never overwrite diagnostic evidence')
    env=dict(os.environ)
    for name in THREADS: env[name]='1'
    started=time.monotonic()
    try:
        process=subprocess.run([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'--child','--diagnose-only'],env=env,timeout=SECONDS)
        if time.monotonic()-started>SECONDS: raise subprocess.TimeoutExpired('late diagnostic completion',SECONDS)
    except subprocess.TimeoutExpired:
        if not REJECTION.exists(): publish(REJECTION,{'diagnosticOnly':True,'acceptedSeal':False,'fitApproved':False,'error':'Hard30s; partial output retained, never a seal'})
        raise
    return process.returncode

if __name__=='__main__': raise SystemExit(main(sys.argv[1:]))
