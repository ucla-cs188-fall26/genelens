"""Read-only verification of the one fixed local graph capture; stdout only."""
import importlib.util
import json
from pathlib import Path
import stat
import sys
from collections import Counter

sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('graph',Path(__file__).with_name('identifier-evidence-graph-v2.py'))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
root=m.OUTPUT
for path in (root,*root.parents):
    info=path.lstat()
    if not stat.S_ISDIR(info.st_mode) or getattr(info,'st_file_attributes',0)&1024:
        raise ValueError('Capture ancestor must be ordinary directory.')
expected={'completed.json','failure-or-incomplete.json','evidence-graph.json.gz'}
if {p.name for p in root.iterdir()}!=expected: raise ValueError('Capture files changed or failure marker exists.')
reserved=0
def read(name,limit):
    global reserved
    path=root/name; info=path.lstat()
    if not stat.S_ISREG(info.st_mode) or getattr(info,'st_file_attributes',0)&1024:
        raise ValueError('Nonregular/reparse capture file.')
    if info.st_size>limit or reserved+info.st_size+1>m.OUTPUT_LIMIT:
        raise ValueError('Read cap before open.')
    reserved+=info.st_size+1
    with path.open('rb') as stream: raw=stream.read(info.st_size+1)
    if len(raw)!=info.st_size: raise ValueError('Capture file changed.')
    return raw
complete=json.loads(read('completed.json',16384))
incomplete=json.loads(read('failure-or-incomplete.json',16384))
if complete['status']!='complete' or complete['scientificAcceptance'] is not False or incomplete['status']!='incomplete':
    raise ValueError('Capture status mismatch.')
if complete['artifact']!='evidence-graph.json.gz': raise ValueError('Artifact identity mismatch.')
graph=m.decode_compressed(read('evidence-graph.json.gz',m.OUTPUT_LIMIT-m.FAILURE_RESERVE),complete['storage'])
counts=Counter(n[0] for n in graph['nodes'])
if {k:counts[k] for k in ('vcf','metadata','base','sgdp','anchor')}!={'vcf':4151,'metadata':4151,'base':2504,'sgdp':344,'anchor':278}:
    raise ValueError('Original complete record census mismatch.')
if sum(n[0]=='vcf' and 'candidate' in n[4] for n in graph['nodes'])!=62: raise ValueError('Candidate flags lost.')
nodes=[n for c in graph['components'] for n in c['nodes']]
edges=[e for c in graph['components'] for e in c['edges']]
if sorted(nodes)!=list(range(len(graph['nodes']))) or sorted(edges)!=list(range(len(graph['edges']))):
    raise ValueError('Component partition lost or duplicated records/edges.')
for component in graph['components']:
    members=set(component['nodes'])
    if any(graph['edges'][e][0] not in members or graph['edges'][e][1] not in members for e in component['edges']):
        raise ValueError('Edge crosses component partition.')
for key in ('canonicalDonorsChosen','relatednessClosureProved','sealApproved','fitApproved'):
    if graph[key] is not False: raise ValueError('Unauthorized scientific acceptance.')
if graph['helperClosurePins']!=m.CLOSURE_PINS or graph['rawReadBudget']['limit']!=m.RAW_LIMIT:
    raise ValueError('Helper/budget contract mismatch.')
inventory=graph['sourceInventories']
candidates=[row for row in inventory['inventory'] if row['candidate']]
candidate_nodes={i for i,n in enumerate(graph['nodes']) if n[0]=='vcf' and 'candidate' in n[4]}
candidate_components=[c for c in graph['components'] if candidate_nodes.intersection(c['nodes'])]
diagnostics={
    'populationLabels':dict(Counter((row.get('metadata') or {}).get('population') for row in candidates)),
    'highQualityFlags':dict(Counter(str((row.get('metadata') or {}).get('highQuality')) for row in candidates)),
    'relatedFlags':dict(Counter(str((row.get('metadata') or {}).get('related')) for row in candidates)),
    'candidateMissingHeader':len(inventory['candidateMissingHeader']),
    'candidateEvidenceComponents':len(candidate_components),
    'candidateComponentsWithSgdpRecord':sum(any(graph['nodes'][i][0]=='sgdp' for i in c['nodes']) for c in candidate_components),
    'donorOverlapOrEligibilityInferred':False,
}
print(json.dumps({'integrity':'PASS','recordKinds':dict(counts),'edges':len(edges),'components':len(graph['components']),
    'candidateFlags':62,'sgdpPublicLabels':sum(n[0]=='sgdp' and 'public-source-label' in n[4] for n in graph['nodes']),
    'storage':complete['storage'],'rawReadBudget':graph['rawReadBudget'],
    'candidateSourceDiagnostics':diagnostics,'scientificAcceptance':False},indent=2))
