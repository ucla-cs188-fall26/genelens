"""Descriptive sourceQC for ALL278 and America-metadata22; NO model fitting."""
import argparse
import collections
import hashlib
import json
import pathlib
import time
import numpy as np

HERE=pathlib.Path(__file__).parent
ARCHIVE=pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-sgdp-full23770-v1')
AUDIT_SHA='00c78539dbaac7894f3b17fb4ff7fcfa4c534286447f2d0c378de2484b1b671d'


def sha(path):
    digest=hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda:source.read(1048576),b''):
            digest.update(block)
    return digest.hexdigest()


def observations(dosage,pl,pl_mask,ad,ad_mask,gp,gp_mask):
    if dosage.ndim!=2 or dosage.dtype!=np.uint8 or np.any(dosage>3):
        raise ValueError('Literal dosage0..3 matrix required')
    rows,samples=dosage.shape
    for data,mask,width,kind in ((pl,pl_mask,3,'i'),(ad,ad_mask,2,'i'),(gp,gp_mask,3,'f')):
        if data.shape!=(rows,samples,width) or mask.shape!=data.shape or mask.dtype!=np.uint8 or np.any(mask>4) or data.dtype.kind!=kind:
            raise ValueError('Explicit typedfield/vector/mask shapes required')
    known=dosage<3
    pl_valid=np.all(pl_mask==0,axis=2)
    ad_valid=np.all(ad_mask==0,axis=2)
    gp_valid=np.all(gp_mask==0,axis=2)
    gp_values=gp[gp_mask==0]
    if np.any(pl[pl_mask==0]<0) or np.any(ad[ad_mask==0]<0) or np.any(~np.isfinite(gp_values)) or np.any((gp_values<0)|(gp_values>1)):
        raise ValueError('Valid sourcevalue malformed')
    ordered=np.sort(pl.astype(np.int64),axis=2)
    gap=ordered[:,:,1]-ordered[:,:,0]
    best=np.argmin(pl,axis=2)  # NumberG diploidbiallelic order00,01,11.
    unique=pl_valid&(gap>0)
    supported=pl_valid&ad_valid&(gap>=20)&(ad.sum(axis=2,dtype=np.int64)>=10)
    flags={'imputedGTCalled':known,'imputedGTMissing':~known,'uniquePL':unique,
           'uniquePLConcordantGT':unique&known&(best==dosage),'uniquePLDiscordantGT':unique&known&(best!=dosage),
           'PL20AD10Informative':supported,'PL20AD10ConcordantGT':supported&known&(best==dosage),
           'PL20AD10DiscordantGT':supported&known&(best!=dosage),'PL20AD10MissingImputedGT':supported&~known,
           'GPmaxAtLeastPoint9':gp_valid&(np.max(gp,axis=2)>=.9)}
    for field,mask in (('PL',pl_mask),('AD',ad_mask),('GP',gp_mask)):
        flags[field+'Complete']=np.all(mask==0,axis=2)
        for code,label in ((1,'Missing'),(2,'Padding'),(3,'Absent'),(4,'Invalid')):
            flags[field+label]=np.any(mask==code,axis=2)
    return {name:values.sum(axis=0,dtype=np.int64) for name,values in flags.items()}


def aggregate(records):
    """Fixedsite denominators retained; labels describe publishedmetadata only."""
    groups={}
    for record in records:
        population=record['population']
        groups.setdefault(population,[]).append(record)
    result=[]
    for population,members in sorted(groups.items()):
        totals={key:sum(row['counts'][key] for row in members) for key in members[0]['counts']}
        result.append({'population':population,'regions':sorted({row['region'] for row in members}),
                       'samples':len(members),'sampleIds':[row['id'] for row in members],
                       'counts':totals,'fixedSitesPerSample':23770,
                       'fixedSiteImputedCallRateMin':min(row['fixedSiteImputedCallRate'] for row in members),
                       'fixedSiteImputedCallRateMax':max(row['fixedSiteImputedCallRate'] for row in members),
                       'fixedSitePL20AD10RateMin':min(row['fixedSitePL20AD10Rate'] for row in members),
                       'fixedSitePL20AD10RateMax':max(row['fixedSitePL20AD10Rate'] for row in members)})
    return result


def run(output):
    if output.exists():
        raise ValueError('No descriptive reportoverwrite')
    if output.resolve().parent!=ARCHIVE.resolve():
        raise ValueError('NewDarchive descriptiveoutput required')
    started=time.monotonic()
    if sha(ARCHIVE/'audit-structural-v1.json')!=AUDIT_SHA:
        raise ValueError('Pinned completedstructural audit required')
    audit=json.loads((ARCHIVE/'audit-structural-v1.json').read_bytes())
    report=json.loads((ARCHIVE/'report-attempt-0.json').read_bytes())
    if sha(ARCHIVE/'report-attempt-0.json')!=audit['reportSha256'] or not audit['structuralAuditPassed']:
        raise ValueError('Acquisitionreport identity mismatch')
    metadata=json.loads((HERE/'sgdp-public-header-authority-v2.json').read_bytes())
    with (ARCHIVE/'journal.jsonl').open() as source:
        header=json.loads(source.readline())
    if sha(HERE/'sgdp-public-header-authority-v2.json')!=header['publicAuthoritySha256']:
        raise ValueError('Frozenmetadata population/region authoritybytes changed')
    if [row['headerSample'] for row in metadata['samples']]!=report['sampleOrder']:
        raise ValueError('Exactpublic278sample order')
    arrays={}
    for name,digest in report['arraySha256'].items():
        path=ARCHIVE/(name+'.npy')
        if sha(path)!=digest:
            raise ValueError('Frozen derivedarraySHA mismatch')
        arrays[name]=np.load(path,mmap_mode='r',allow_pickle=False)
    totals=collections.defaultdict(lambda:np.zeros(278,dtype=np.int64))
    for begin in range(0,23770,256):
        stop=min(begin+256,23770)
        counts=observations(arrays['dosage'][begin:stop],arrays['PL'][begin:stop],arrays['PL-mask'][begin:stop],
                            arrays['AD'][begin:stop],arrays['AD-mask'][begin:stop],arrays['GP'][begin:stop],arrays['GP-mask'][begin:stop])
        for key,value in counts.items():
            totals[key]+=value
    people=[]
    for index,source in enumerate(metadata['samples']):
        counts={key:int(values[index]) for key,values in totals.items()}
        people.append({'id':source['headerSample'],'population':source['population'],'region':source['region'],
                       'permission':source['permission'],'counts':counts,'fixedSites':23770,'exactPresentSites':22684,
                       'fixedSiteImputedCallRate':counts['imputedGTCalled']/23770,
                       'fixedSitePL20AD10Rate':counts['PL20AD10Informative']/23770,
                       'presentSitePL20AD10Rate':counts['PL20AD10Informative']/22684})
    america=[person for person in people if person['region']=='America']
    if len(people)!=278 or len(america)!=22:
        raise ValueError('Frozen ALL278/America22cohort census')
    summaries={}
    for name,members in (('all-public278',people),('America-metadata22',america)):
        summaries[name]={'samples':len(members),'populations':len({row['population'] for row in members}),
                         'counts':{key:sum(row['counts'][key] for row in members) for key in totals},
                         'PL20AD10FixedSiteRateMin':min(row['fixedSitePL20AD10Rate'] for row in members),
                         'PL20AD10FixedSiteRateMax':max(row['fixedSitePL20AD10Rate'] for row in members)}
    result={'schema':'biolens-sgdp-descriptive-source-QC/1','structuralAuditSha256':AUDIT_SHA,
            'publicAuthoritySha256':header['publicAuthoritySha256'],
            'reportSha256':audit['reportSha256'],'arraySha256':report['arraySha256'],
            'scopeSummaries':summaries,'all278Samples':people,'all278Populations':aggregate(people),
            'America22Samples':america,'America22Populations':aggregate(america),
            'numberGContract':'Diploidbiallelic genotypeorder00,01,11; argminPLindex is0/1/2 ALTdosage. TiedPL is not unique.',
            'sourceDependence':'GT/DS/GP are GLIMPSE1KGimputation; PL/AD originalmpileup/bcftools. Agreement is NOT independent1KGvalidation or Nativegold.',
            'diagnosticRule':'PL20AD10 and GPpoint9 are PRIORexploratory descriptors only, NOT accepted scientificQC or thresholdfit.',
            'markerStatusCounts':audit['statusCounts'],'elapsedSeconds':time.monotonic()-started,
            'modelFitted':False,'kinshipComputed':False,'finalTestEvaluated':False,'validatedReference':False,'validatedModel':False}
    with output.open('x') as target:
        json.dump(result,target,indent=2,allow_nan=False)
    print(json.dumps({'scopeSummaries':summaries,'elapsedSeconds':result['elapsedSeconds'],'modelFitted':False}),flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=pathlib.Path)
    args=parser.parse_args()
    run(args.output)
