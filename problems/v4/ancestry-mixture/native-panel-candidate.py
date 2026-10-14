"""Synthetic/offline prospective cohort and TRAIN-only panel helpers; no CLI."""
import hashlib
import importlib.util
import pathlib
import numpy as np

spec=importlib.util.spec_from_file_location('candidate_protocol',pathlib.Path(__file__).with_name('protocol-qc.py'))
protocol=importlib.util.module_from_spec(spec); spec.loader.exec_module(protocol)
GROUPS=('AFR','EAS','EUR','SAS','SGDP-America-metadata')


def train_indices(matrix,ids,train_ids):
    if not isinstance(matrix,np.ndarray) or matrix.ndim!=2 or matrix.dtype!=np.uint8 or matrix.shape[0]!=len(ids):
        raise ValueError('Literal dosage matrix metadata required')
    if type(ids) is not list or type(train_ids) is not list or any(type(v) is not str or not v for v in ids+train_ids):
        raise ValueError('Literal source ID lists required')
    if len(set(ids))!=len(ids) or len(set(train_ids))!=len(train_ids) or train_ids!=sorted(train_ids) or not set(train_ids)<=set(ids):
        raise ValueError('Exact unique ordered TRAIN identities required')
    indices={name:i for i,name in enumerate(ids)}
    rows=[indices[name] for name in train_ids]
    # NEVER inspect CAL/TEST genotype rows, including validation scans.
    if any(np.any(matrix[row]>3) for row in rows): raise ValueError('Invalid TRAIN dosage')
    return rows


def site_key(site):
    if type(site) is not tuple or len(site)!=4: raise ValueError('Exact site tuple required')
    contig,pos,ref,alt=site
    if type(contig) is not str or contig not in tuple(str(i) for i in range(1,23)) or type(pos) is not int or pos<0:
        raise ValueError('Canonical autosome and literal zero-based position required')
    if type(ref) is not str or type(alt) is not str or ref not in ('A','C','G','T') or alt not in ('A','C','G','T') or ref==alt:
        raise ValueError('Exact biallelic SNP alleles required')
    return int(contig),pos,ref,alt


def basis(row):
    if row['source']=='1KG' and row['group'] in GROUPS[:4] and row['population'] not in ('ACB','ASW'):
        return row['group']
    if row['source']=='SGDP' and row['region']=='America': return GROUPS[-1]
    return None


def partitions(samples,components,retained,config):
    protocol.validate(config)
    if len(set(retained))!=len(retained) or not set(retained)<=set(samples): raise ValueError('Foreign retained IDs')
    flat=[name for component in components for name in component]
    if len(set(flat))!=len(flat) or set(flat)!=set(samples): raise ValueError('Components must cover full universe once')
    eligible=set(retained)&{name for name,row in samples.items() if basis(row)}
    usable=[sorted(component) for component in components if set(component)&eligible]
    populations=sorted({samples[name]['population'] for name in eligible})
    totals={pop:sum(samples[name]['population']==pop for name in eligible) for pop in populations}
    occupancy={pop:[0,0,0] for pop in populations}
    keys=('train','cal','test'); fractions=(.7,.15,.15)
    result={key:[] for key in keys}; whole={key:[] for key in keys}
    ordered=sorted(usable,key=lambda component:hashlib.sha256((str(config['seed'])+':'+','.join(component)).encode()).digest())
    for component in ordered:
        members=[name for name in component if name in eligible]
        weights={pop:sum(samples[name]['population']==pop for name in members) for pop in populations}
        costs=[sum(weights[pop]*occupancy[pop][i]/(fractions[i]*totals[pop]) for pop in populations) for i in range(3)]
        i=min(range(3),key=lambda index:(costs[index],index))
        result[keys[i]].append(min(members))
        whole[keys[i]].append(component)
        for pop in populations: occupancy[pop][i]+=weights[pop]
    counts={key:{group:sum(basis(samples[name])==group for name in result[key]) for group in GROUPS} for key in keys}
    if any(counts[key][group]<config['minimumGroups'][key] for key in keys for group in GROUPS):
        raise ValueError('Insufficient independent basis components; no repartition or quota edge pruning')
    return {'representatives':{key:sorted(value) for key,value in result.items()},
            'fullComponents':whole,'counts':counts,'fitApproved':False}


def train_panel(matrix,sites,train_ids,ids,samples,config):
    protocol.validate(config)
    train_indices(matrix,ids,train_ids)
    if matrix.shape[1]!=len(sites): raise ValueError('Exact site metadata dimensions required')
    keys=[site_key(site) for site in sites]
    if keys!=sorted(keys) or len(set(keys))!=len(keys): raise ValueError('Natural autosome/position/REF/ALT order required')
    indices={name:i for i,name in enumerate(ids)}
    if any(name not in samples or basis(samples[name]) is None for name in train_ids):
        raise ValueError('Every TRAIN representative must belong to the declared eligible basis')
    groups={group:[indices[name] for name in train_ids if basis(samples[name])==group] for group in GROUPS}
    if any(len(rows)<10 for rows in groups.values()): raise ValueError('Insufficient TRAIN group')
    retained=[]; rejected=[]
    for later,site in enumerate(sites):
        reason=None
        for group in GROUPS:
            count=sum(matrix[row,later]!=3 for row in groups[group])
            if count*10<len(groups[group])*9 or count<config['minimumObservedFrequency']:
                reason={'marker':later,'reason':'insufficient-TRAIN-marker-coverage-or-frequency-count',
                        'group':group,'called':count,'total':len(groups[group])}
                break
        if reason is not None:
            rejected.append(reason); continue
        for earlier in retained:
            previous=sites[earlier]
            if previous[0]!=site[0] or (previous[1]//100000)*100000+500000<=site[1]: continue
            complete=[]
            for group in GROUPS:
                complete.append([[int(matrix[row,earlier]),int(matrix[row,later])] for row in groups[group]
                                 if matrix[row,earlier]!=3 and matrix[row,later]!=3])
            decision=protocol.ld_decision(complete,config)
            if decision['rejectLater']:
                reason={'marker':later,'against':earlier,**decision}; break
        if reason is None: retained.append(later)
        else: rejected.append(reason)
    return {'retained':retained,'rejected':rejected,'trainIds':list(train_ids),'fitApproved':False}


def frequencies(matrix,ids,train_ids,samples,markers,config):
    protocol.validate(config)
    train_indices(matrix,ids,train_ids)
    if type(markers) is not list or any(type(v) is not int or not 0<=v<matrix.shape[1] for v in markers) or markers!=sorted(set(markers)):
        raise ValueError('Literal sorted unique marker indices required')
    indices={name:i for i,name in enumerate(ids)}
    if any(name not in samples or basis(samples[name]) is None for name in train_ids):
        raise ValueError('Ineligible background cannot enter TRAIN pooled prior')
    values=matrix[[indices[name] for name in train_ids]][:,markers]
    called=values!=3
    pooled=(np.sum(np.where(called,values,0),axis=0)+.5)/(2*np.sum(called,axis=0)+1)
    models={'jeffreys':{},'train-pooled-prior-lambda1':{}}
    for group in GROUPS:
        selected=[i for i,name in enumerate(train_ids) if basis(samples[name])==group]
        group_values=values[selected]; observed=group_values!=3
        n=np.sum(observed,axis=0); alt=np.sum(np.where(observed,group_values,0),axis=0)
        if np.any(n<config['minimumObservedFrequency']) or np.any(n*10<len(selected)*9):
            raise ValueError('Unqualified marker: insufficient observed TRAIN frequency/coverage; filter in panel stage')
        models['jeffreys'][group]=((alt+.5)/(2*n+1)).tolist()
        models['train-pooled-prior-lambda1'][group]=((alt+pooled)/(2*n+1)).tolist()
    return {'models':models,'trainIds':list(train_ids),'fitApproved':False}
