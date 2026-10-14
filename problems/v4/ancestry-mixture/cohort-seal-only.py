"""Pure metadata cohort sealing. No genotype loading, frequencies or fitting."""
import hashlib
import importlib.util
import json
import pathlib

HERE=pathlib.Path(__file__).parent
spec=importlib.util.spec_from_file_location('seal_protocol',HERE/'protocol-qc.py')
protocol=importlib.util.module_from_spec(spec); spec.loader.exec_module(protocol)
GROUPS=('AFR','EAS','EUR','SAS','SGDP-America-metadata')


def basis(row):
    if row['source']=='1KG' and row['group'] in GROUPS[:4] and row['population'] not in ('ACB','ASW'): return row['group']
    if row['source']=='SGDP' and row['region']=='America': return GROUPS[-1]
    return None


def seal(samples,components,retained,config):
    protocol.validate(config)
    if type(samples) is not dict or any(type(name) is not str or not name or type(row) is not dict for name,row in samples.items()):
        raise ValueError('Literal source-qualified metadata required')
    if type(components) is not list or any(type(group) is not list or not group or any(type(name) is not str for name in group) for group in components):
        raise ValueError('Literal whole-component metadata required')
    flat=[name for group in components for name in group]
    if len(set(flat))!=len(flat) or set(flat)!=set(samples): raise ValueError('Full source graph coverage required')
    if type(retained) is not list or any(type(name) is not str for name in retained) or len(set(retained))!=len(retained) or not set(retained)<=set(samples):
        raise ValueError('Exact QC retained identities required')
    for name,row in samples.items():
        if set(row)!={'source','group','population','region'} or any(type(v) is not str or not v for v in row.values()): raise ValueError('Explicit metadata fields required')
        if row['source'] not in ('1KG','SGDP') or not name.startswith(row['source']+':'): raise ValueError('Source namespace mismatch')
    eligible=set(retained)&{name for name,row in samples.items() if basis(row)}
    populations=sorted({samples[name]['population'] for name in eligible})
    total={pop:sum(samples[name]['population']==pop for name in eligible) for pop in populations}
    count={pop:[0,0,0] for pop in populations}
    keys=('train','cal','test'); fractions=(.7,.15,.15)
    selected={key:[] for key in keys}; assigned={key:[] for key in keys}
    usable=[sorted(group) for group in components if set(group)&eligible]
    ordered=sorted(usable,key=lambda group:hashlib.sha256((str(config['seed'])+':'+','.join(group)).encode()).digest())
    for group in ordered:
        members=[name for name in group if name in eligible]
        weights={pop:sum(samples[name]['population']==pop for name in members) for pop in populations}
        costs=[sum(weights[pop]*count[pop][i]/(fractions[i]*total[pop]) for pop in populations) for i in range(3)]
        i=min(range(3),key=lambda index:(costs[index],index))
        selected[keys[i]].append(min(members)); assigned[keys[i]].append(group)
        for pop in populations: count[pop][i]+=weights[pop]
    counts={key:{group:sum(basis(samples[name])==group for name in selected[key]) for group in GROUPS} for key in keys}
    if any(counts[key][group]<config['minimumGroups'][key] for key in keys for group in GROUPS):
        raise ValueError('Insufficient independent basis components; no repartition/TEST borrowing')
    return {'representatives':{key:sorted(value) for key,value in selected.items()},'fullComponents':assigned,
            'allSourceComponents':sorted((sorted(group) for group in components),key=lambda group:group[0]),
            'counts':counts,'seed':config['seed'],'fitApproved':False,'genotypesRead':False,
            'calibrationEvaluated':False,'finalTestEvaluated':False}
