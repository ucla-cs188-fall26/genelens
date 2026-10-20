"""In-memory native CAL metadata admission ONLY. No IO, genotype access or CLI.

Supplied digest pins are a caller trust boundary, NOT new root authority.
Passing synthetic fixtures does not validate ancestry percentages.
"""
import hashlib
import json
import math

GROUPS=('AFR','EAS','EUR','SAS','SGDP-America-metadata')
MODELS=('jeffreys','train-pooled-prior-lambda1')
CONFIG={
 'status':'proposed-not-fit-approved','seed':20261013,'markerCount':23770,
 'sampleCoverage':.9,'pairCoverage':.9,'markerGroupCoverage':.9,'minimumObservedFrequency':10,
 'minimumGroups':{'train':10,'cal':3,'test':3},
 'ld':{'windowBp':500000,'stepBp':100000,'minimumCommon':10,'minimumMAC':5,'maximumR2':.1,
       'aggregation':'equal-five-basis-group-standardized-cross-products',
       'callCounts':'pairwise-common-called-individuals-per-basis-group',
       'variance':'pairwise-common-population-variance','groupGuard':'maximum-each-basis-group-r2',
       'unassessable':'reject-later-genomic-order-marker'},
 'resolution':'ascending-pair-id-lower-calls-lower-hets-larger-id'}


def sha(raw):
 return hashlib.sha256(raw).hexdigest()


def canonical(value):
 return json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False).encode()


def exact(actual,expected):
 if type(actual) is not type(expected): return False
 if type(expected) is dict:
  return set(actual)==set(expected) and all(exact(actual[k],v) for k,v in expected.items())
 if type(expected) is list:
  return len(actual)==len(expected) and all(exact(a,b) for a,b in zip(actual,expected))
 return actual==expected


def basis(row):
 if row['source']=='1KG' and row['group'] in GROUPS[:4] and row['population'] not in ('ACB','ASW'): return row['group']
 if row['source']=='SGDP' and row['region']=='America': return GROUPS[-1]
 return None


def sealed_allocation(samples,components,retained,seal):
 """Validate pinned original allocation, NOT reseal or infer relationships."""
 if type(samples) is not dict or not samples or type(components) is not list or not components:
  raise ValueError('Complete original source metadata required')
 for name,row in samples.items():
  if type(name) is not str or type(row) is not dict or set(row)!={'source','group','population','region'} or any(type(v) is not str or not v for v in row.values()):
   raise ValueError('Literal qualified source metadata required')
  if row['source'] not in ('1KG','SGDP') or not name.startswith(row['source']+':') or len(name)<=len(row['source'])+1:
   raise ValueError('Source-qualified identity required')
 if any(type(g) is not list or not g or any(type(n) is not str for n in g) or g!=sorted(set(g)) for g in components):
  raise ValueError('Whole canonical original components required')
 flat=[n for g in components for n in g]
 if len(set(flat))!=len(flat) or set(flat)!=set(samples): raise ValueError('Every source/background bridge must remain present')
 if type(retained) is not list or any(type(n) is not str for n in retained) or len(set(retained))!=len(retained) or not set(retained)<=set(samples):
  raise ValueError('Exact retained source identities required')
 eligible=set(retained)&{n for n,row in samples.items() if basis(row)}
 keys=('train','cal','test')
 if type(seal) is not dict or type(seal.get('representatives')) is not dict or set(seal['representatives'])!=set(keys) or type(seal.get('fullComponents')) is not dict or set(seal['fullComponents'])!=set(keys):
  raise ValueError('Three original pinned partitions required')
 assigned=seal['fullComponents']; selected=seal['representatives']
 expected={tuple(g) for g in components if set(g)&eligible}; observed=set(); counts={}
 for key in keys:
  groups=assigned[key]
  if type(groups) is not list or any(type(g) is not list or not g or any(type(n) is not str for n in g) or g!=sorted(set(g)) for g in groups): raise ValueError('Whole original assigned components required')
  for group in groups:
   item=tuple(group)
   if item not in expected or item in observed: raise ValueError('Borrowed, split or hidden-bridge component')
   observed.add(item)
  representatives=sorted(min(set(g)&eligible) for g in groups)
  if selected[key]!=representatives: raise ValueError('Original eligible representative required')
  counts[key]={g:sum(basis(samples[n])==g for n in representatives) for g in GROUPS}
 if observed!=expected: raise ValueError('Missing original eligible component')
 if any(counts[k][g]<CONFIG['minimumGroups'][k] for k in keys for g in GROUPS):
  raise ValueError('Original independent 10/3/3 minimums required; no borrowing or repartition')
 return {'representatives':{k:sorted(v) for k,v in selected.items()},'fullComponents':assigned,
         'allSourceComponents':sorted(components,key=lambda g:g[0]),'counts':counts,'seed':CONFIG['seed'],
         'fitApproved':False,'genotypesRead':False,'calibrationEvaluated':False,'finalTestEvaluated':False}


def prepare_native_calibration(documents,pins,*,reader=None,**requests):
 """Validate pinned original UTF8 documents; return metadata, NEVER read CAL.

Documents: trainPanel, cohortSeal, approvedProtocol, qcReport, referenceSamples,
publicAuthority,
markerOrder (original ASCII VCF-coordinate site lines). No genotype argument.
Pins bind original bytes, not a reserialized replacement. They require separate
external authorization; this function cannot establish scientific authority.
"""
 if reader is not None or requests: raise ValueError('No reader, TEST data, refit or approval requests permitted')
 names={'trainPanel','cohortSeal','approvedProtocol','qcReport','referenceSamples','publicAuthority','markerOrder'}
 if type(documents) is not dict or set(documents)!=names or type(pins) is not dict or set(pins)!=names:
  raise ValueError('Exact original document closure required; no genotype/TEST payload')
 for name in names:
  raw=documents[name]; pin=pins[name]
  if type(raw) is not bytes or len(raw)>32*1024*1024 or type(pin) is not str or len(pin)!=64 or any(c not in '0123456789abcdef' for c in pin) or sha(raw)!=pin:
   raise ValueError('Original document digest mismatch: '+name)
 def decode(name):
  def pairs(values):
   result={}
   for k,v in values:
    if k in result: raise ValueError('Duplicate JSON key')
    result[k]=v
   return result
  return json.loads(documents[name],object_pairs_hook=pairs,parse_constant=lambda _:(_ for _ in ()).throw(ValueError('Nonfinite JSON')))
 train=decode('trainPanel'); seal=decode('cohortSeal'); protocol=decode('approvedProtocol'); qc=decode('qcReport')
 samples={}
 for line in documents['referenceSamples'].decode('ascii').splitlines()[1:]:
  if not line.strip(): continue
  row=line.split()
  if len(row)<3 or '1KG:'+row[0] in samples: raise ValueError('Unique original reference metadata required')
  samples['1KG:'+row[0]]={'source':'1KG','population':row[1],'group':row[2],'region':'not-applicable'}
 if len(samples)!=2504: raise ValueError('All original 2504 reference identities required')
 authority=decode('publicAuthority')
 if type(authority) is not dict or type(authority.get('samples')) is not list: raise ValueError('Original public sample authority required')
 for row in authority['samples']:
  if type(row) is not dict or any(type(row.get(k)) is not str or not row[k] for k in ('headerSample','permission','population','region')): raise ValueError('Explicit public metadata required')
  name='SGDP:'+row['headerSample']
  if row['permission']!='FullyPublic/X' or name in samples: raise ValueError('Unique explicitly public SGDP identity required')
  samples[name]={'source':'SGDP','population':row['population'],'group':'geography-not-pure-ancestry','region':row['region']}
 if len(samples)!=2782: raise ValueError('All original 2782 source identities required')
 if not exact(protocol,{'schema':'biolens-approved-native-source-protocol/1','approval':'source-qc-only-not-fit','config':CONFIG}):
  raise ValueError('Exact original QC-only protocol required')
 if type(qc) is not dict or qc.get('schema')!='biolens-q1-combined-source-qc/1' or qc.get('complete') is not True or any(qc.get(k) is not False for k in ('fitApproved','partitioned','frequenciesFitted','calibrationEvaluated','finalTestEvaluated')):
  raise ValueError('Original QC-only report required')
 rebuilt=sealed_allocation(samples,qc.get('allSourceComponents'),qc.get('retained'),seal)
 if type(seal) is not dict or seal.get('schema')!='biolens-cohort-seal-only/1' or seal.get('complete') is not True or any(not exact(seal.get(k),v) for k,v in rebuilt.items()):
  raise ValueError('Original complete frozen allocation mismatch')
 if type(train) is not dict or train.get('schema')!='biolens-train-panel-only/1' or train.get('complete') is not True or train.get('basisGroups')!=list(GROUPS) or train.get('markerCount')!=23770:
  raise ValueError('Original ordered native TRAIN artifact required')
 if any(train.get(k) is not False for k in ('fitApproved','ancestryFitApproved','calibrationEvaluated','finalTestEvaluated','freshFullMatrixRehash')):
  raise ValueError('TRAIN-only artifact cannot authorize scientific release')
 metadata=train.get('metadataSha256',{})
 for key,doc in [('cohortSeal','cohortSeal'),('qcReport','qcReport'),('approvedProtocol','approvedProtocol'),('markerOrder','markerOrder'),('referenceSamples','referenceSamples'),('publicAuthority','publicAuthority')]:
  if metadata.get(key)!=pins[doc]: raise ValueError('Original TRAIN lineage mismatch: '+key)
 ids=rebuilt['representatives']['train']
 if train.get('trainIds')!=ids or set(train.get('trainRowSha256',{}))!=set(ids): raise ValueError('Exact sealed TRAIN provenance required')
 for value in train['trainRowSha256'].values():
  if type(value) is not str or len(value)!=64 or any(c not in '0123456789abcdef' for c in value): raise ValueError('TRAIN row digest required')
 sites=[]
 for line in documents['markerOrder'].decode('ascii').splitlines():
  fields=line.split(':')
  if len(fields)!=4 or fields[0] not in tuple(str(n) for n in range(1,23)) or not fields[1].isascii() or not fields[1].isdigit() or int(fields[1])<1 or fields[2] not in ('A','C','G','T') or fields[3] not in ('A','C','G','T') or fields[2]==fields[3]:
   raise ValueError('Literal original VCF marker order required')
  sites.append((int(fields[0]),int(fields[1]),fields[2],fields[3]))
 if len(sites)!=23770 or sites!=sorted(set(sites)): raise ValueError('All original ordered markers required')
 panel=train.get('panel',{}); retained=panel.get('retained'); rejected=panel.get('rejected')
 if type(retained) is not list or not retained or any(type(i) is not int or not 0<=i<23770 for i in retained) or retained!=sorted(set(retained)) or type(rejected) is not list:
  raise ValueError('Frozen retained marker census required')
 excluded=[r.get('marker') if type(r) is dict else None for r in rejected]
 if any(type(i) is not int or not 0<=i<23770 for i in excluded) or sorted(retained+excluded)!=list(range(23770)) or panel.get('trainIds')!=ids or panel.get('fitApproved') is not False:
  raise ValueError('Complete original TRAIN marker partition required')
 frequencies=train.get('frequencies',{})
 if frequencies.get('trainIds')!=ids or frequencies.get('fitApproved') is not False or set(frequencies.get('models',{}))!=set(MODELS): raise ValueError('Frozen TRAIN-only frequencies required')
 for model in MODELS:
  values=frequencies['models'][model]
  if type(values) is not dict or set(values)!=set(GROUPS): raise ValueError('Exact native frequency basis required')
  for vector in values.values():
   if type(vector) is not list or len(vector)!=len(retained) or any(type(v) not in (int,float) or not math.isfinite(v) or not 0<v<1 for v in vector): raise ValueError('Finite frozen frequency dimensions required')
  rank=train.get('trainContrastDiagnostics',{}).get(model,{})
  if type(rank.get('rank')) is not int or rank['rank']!=4 or rank.get('requiredRank')!=4: raise ValueError('Original TRAIN contrast rank required; not accuracy certification')
 if train.get('primaryModel')!=MODELS[0] or train.get('sensitivityModel')!=MODELS[1]: raise ValueError('No model switching/refit permitted')
 return {'schema':'biolens-native-calibration-input/1','status':'metadata-prepared-not-authorized',
         'documentSha256':dict(pins),'basisGroups':list(GROUPS),'trainIds':list(ids),
         'calIds':list(rebuilt['representatives']['cal']),'calComponents':json.loads(canonical(rebuilt['fullComponents']['cal'])),
         'testComponentSha256':sha(canonical(rebuilt['fullComponents']['test'])),
         'retainedMarkers':list(retained),'retainedMarkerSha256':sha(canonical([sites[i] for i in retained])),
         'retainedMarkerCoordinateConvention':'original VCF POS1; TRAIN LD uses POS1 minus1; retainedMarkers are original zero-based row indices',
         'frequencySha256':sha(canonical(frequencies)),'primaryModel':MODELS[0],'sensitivityModel':MODELS[1],
         'fitApproved':False,'calibrationEvaluated':False,'finalTestEvaluated':False,'genotypesRead':False,
         'limitations':['Supplied pins require external authority.','Metadata preparation is not scientific acceptance or permission to read CAL/TEST.','SGDP America metadata is not certified pure ancestry.']}
