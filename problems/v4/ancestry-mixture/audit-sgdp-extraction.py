"""Independent post-extraction structural/QC audit. No fit/ancestry inference."""
import argparse
import collections
import hashlib
import json
import pathlib
import time
import numpy as np

HERE=pathlib.Path(__file__).parent
ROOT=pathlib.Path('D:/BioLens-Verification-Archive')
PLAN_SHA='9287468a260a31406798e4e4969d40f04095b989ffa90d3cfa1d976f2a4a705d'


def sha(path):
    digest=hashlib.sha256()
    with path.open('rb') as source:
        while True:
            block=source.read(1048576)
            if not block:
                break
            digest.update(block)
    return digest.hexdigest()


def ledger(events,plan):
    if not events or events[0]['kind']!='header' or events[-1]['kind']!='footer' or events[-1]['state']!='complete-fixed-extraction':
        raise ValueError('Completeboundjournalfooter required')
    header=events[0]
    if type(header['priorRequests']) is not int or type(header['priorBytes']) is not int or header['priorRequests']!=157 or header['priorBytes']!=35504604 or header['planSha256']!=PLAN_SHA:
        raise ValueError('Originalglobalbudget/sourceplan identity mismatch')
    by_chromosome={row['chromosome']:row for row in plan['chromosomes']}
    reserves,active,maximum,complete,checkpoints=[],collections.Counter(),0,{},{}
    for event in events[1:]:
        kind=event['kind']
        if kind=='request-reserved':
            chromosome,start,end=event['chromosome'],event['start'],event['end']
            if chromosome not in by_chromosome or type(start) is not int or type(end) is not int or type(event['chargedBytes']) is not int or not 0<=start<=end<by_chromosome[chromosome]['bcfTotalBytes'] or end-start+1>1048576 or event['chargedBytes']!=end-start+1:
                raise ValueError('Invalidreservationbounds')
            key=f'{chromosome}:{start}:{end}'
            active[key]+=1
            maximum=max(maximum,sum(active.values()))
            reserves.append(event)
        elif kind=='range-complete':
            key=event['key']
            chromosome,start,end=key.split(':')
            start,end=int(start),int(end)
            expected='https://sharehost.hms.harvard.edu/genetics/reich_lab/sgdp/phased_data2021/chr.sgdp.pub.'+chromosome+'.bcf'
            if chromosome not in by_chromosome or not 0<=start<=end<by_chromosome[chromosome]['bcfTotalBytes'] or end-start+1>1048576 or type(event['bytes']) is not int or event['url']!=expected or event['etag']!=by_chromosome[chromosome]['bcfEtag'] or event['bytes']!=end-start+1:
                raise ValueError('Rawsource/rangeidentity mismatch')
            if 'externalDirectory' not in event:
                if active[key]<1:
                    raise ValueError('Unreservedrawreceipt')
                active[key]-=1
            elif pathlib.Path(event['externalDirectory']).resolve()!=ROOT.resolve()/'ancestry-mixture-sgdp-transport16-v2':
                raise ValueError('Externalcache authority mismatch')
            if key in complete and any(complete[key][field]!=event[field] for field in ('sha256','url','etag','bytes')):
                raise ValueError('Conflictingduplicate cache receipt')
            complete[key]=event
        elif kind=='interval-complete':
            for state in event['targetStatuses']:
                row=state['row']
                if type(row) is not int or not 0<=row<23770:
                    raise ValueError('Checkpoint rowidentity invalid')
                if state['status']=='absent' and int(state['marker'].split(':')[1])>=event['lastCompletePosition']:
                    raise ValueError('Absencewithoutcompletecrossingrecord')
                checkpoints[row]={key:value for key,value in state.items() if key!='row'}
        elif kind=='failure':
            # Completed failure handling joins workers before footer; a later
            # explicitlyauthorized resume retains charges but starts newinflight.
            active.clear()
        elif kind=='footer' and event['state']!='complete-fixed-extraction':
            active.clear()
    if maximum>2 or sum(active.values())!=0:
        raise ValueError('Max2inflight/completereservation reconciliation failed')
    requests=157+len(reserves)
    charged=35504604+sum(event['chargedBytes'] for event in reserves)
    if requests>45000 or charged>8589934592:
        raise ValueError('Globalresourcecap violated')
    return {'requests':requests,'chargedBytes':charged,'maximumOutstandingReservations':maximum,
            'receipts':complete,'checkpoints':checkpoints}


def validate_states(states,sites,dosage):
    if len(states)!=len(sites) or len(sites)!=23770 or len(set(sites))!=23770:
        raise ValueError('Exact23770uniqueorderedsitecensus required')
    counts=collections.Counter()
    for index,(state,site) in enumerate(zip(states,sites)):
        if state['marker']!=site:
            raise ValueError('Missing/extra/reorderedsite')
        status=state['status']
        counts[status]+=1
        if status not in ('present','present-GT-missing','absent','allele-mismatch'):
            raise ValueError('Unresolved/corruptsite cannot passcomplete audit')
        expected=site.split(':')[2:]
        if status in ('present','present-GT-missing') and expected not in state['observedAlleles']:
            raise ValueError('Presentwithout exactREF/ALT')
        if status in ('absent','allele-mismatch','present-GT-missing') and np.any(dosage[index]!=3):
            raise ValueError('Absence/mismatch/missingGT fabricated into call')
        if status=='allele-mismatch' and (not state['observedAlleles'] or expected in state['observedAlleles']):
            raise ValueError('Mismatchstatuscontradicts alleles')
        if status=='absent' and state['observedAlleles']:
            raise ValueError('Absencestatuscontradicts observedsite')
    return dict(counts)


def caller_qc(dosage,pl,pl_mask,ad,ad_mask,gp,gp_mask):
    """NumberG diploidbiallelic PL order00,01,11; observations, not finalQCfit."""
    pl_valid=np.all(pl_mask==0,axis=2)
    ad_valid=np.all(ad_mask==0,axis=2)
    gp_valid=np.all(gp_mask==0,axis=2)
    ordered=np.sort(pl.astype(np.int64),axis=2)
    gap=ordered[:,:,1]-ordered[:,:,0]
    best=np.argmin(pl,axis=2)
    unique=pl_valid&(gap>0)
    known=dosage<3
    diagnostic=pl_valid&ad_valid&(gap>=20)&(ad.sum(axis=2,dtype=np.int64)>=10)
    return {'observedImputedGT':int(np.count_nonzero(known)),
            'completeCallerPL':int(np.count_nonzero(pl_valid)),
            'uniqueCallerPL':int(np.count_nonzero(unique)),
            'uniqueCallerPLComparedWithGT':int(np.count_nonzero(unique&known)),
            'uniqueCallerPLAgreesGT':int(np.count_nonzero(unique&known&(best==dosage))),
            'uniqueCallerPLDisagreesGT':int(np.count_nonzero(unique&known&(best!=dosage))),
            'PL20AD10Informative':int(np.count_nonzero(diagnostic)),
            'PL20AD10AgreesGT':int(np.count_nonzero(diagnostic&known&(best==dosage))),
            'PL20AD10MissingImputedGT':int(np.count_nonzero(diagnostic&~known)),
            'GPmaxAtLeastPoint9':int(np.count_nonzero(gp_valid&(np.max(gp,axis=2)>=.9)))}


def audit(directory,reference,output):
    if output.exists():
        raise ValueError('No audit overwrite')
    directory=directory.resolve()
    if directory.drive.upper()!='D:' or directory.parent!=ROOT.resolve() or directory.name!='ancestry-mixture-sgdp-full23770-v1':
        raise ValueError('ExactDdataset required')
    started=time.monotonic()
    plan_path=HERE/'sgdp-autosomal-index-header-v1'/'plan.json'
    if sha(plan_path)!=PLAN_SHA:
        raise ValueError('Immutableplan mismatch')
    plan=json.loads(plan_path.read_bytes())
    raw_journal=(directory/'journal.jsonl').read_bytes()
    if not raw_journal.endswith(b'\n') or len(raw_journal)>67108864:
        raise ValueError('Truncated/unboundedjournal')
    events=[json.loads(line) for line in raw_journal.splitlines()]
    bound=ledger(events,plan)
    expected_ranges={f'{row["chromosome"]}:{start}:{min(start+1048575,end)}'
                     for row in plan['chromosomes'] for begin,end in row['coalescedIntervalsInclusive']
                     for start in range(begin,end+1,1048576)}
    if set(bound['receipts'])!=expected_ranges:
        raise ValueError('Plannedphysicalrange missing/extra census mismatch')
    footer=events[-1]
    report_path=directory/f'report-attempt-{footer["attempt"]}.json'
    report=json.loads(report_path.read_bytes())
    if report['state']!='complete-fixed-extraction' or report['aggregateRequests']!=bound['requests'] or report['aggregateChargedBytes']!=bound['chargedBytes'] or not report['allFixedSiteStatusesResolved']:
        raise ValueError('Report/ledger completion or budget discrepancy')
    header=events[0]
    if sha(HERE/'extract-sgdp-sites.py')!=header['extractorSha256'] or any(sha(HERE/name)!=digest for name,digest in header['dependencySha256'].items()):
        raise ValueError('Frozenproducer/dependency bytes changed')
    sites=(reference/'GRCH37.sites').read_text().splitlines()
    if sha(reference/'GRCH37.sites')!=header['sitesSha256']:
        raise ValueError('Originalreference locusbytes changed')
    public=json.loads((HERE/'sgdp-public-header-authority-v2.json').read_bytes())
    samples=[row['headerSample'] for row in public['samples']]
    if sha(HERE/'sgdp-public-header-authority-v2.json')!=header['publicAuthoritySha256'] or len(samples)!=278 or report['sampleOrder']!=samples or hashlib.sha256('\n'.join(samples).encode()).hexdigest()!=header['sampleOrderSha256']:
        raise ValueError('Public278identity/order mismatch')
    shapes={'dosage':((23770,278),'uint8'),'GP':((23770,278,3),'float32'),
            'PL':((23770,278,3),'int32'),'AD':((23770,278,2),'int32'),
            'GP-mask':((23770,278,3),'uint8'),'PL-mask':((23770,278,3),'uint8'),'AD-mask':((23770,278,2),'uint8')}
    arrays={}
    for name,(shape,dtype) in shapes.items():
        path=directory/(name+'.npy')
        if path.resolve().parent!=directory:
            raise ValueError('Derivedpath ownershipescape')
        if sha(path)!=report['arraySha256'][name]:
            raise ValueError('Derivedarray SHA mismatch')
        arrays[name]=np.load(path,mmap_mode='r',allow_pickle=False)
        if arrays[name].shape!=shape or str(arrays[name].dtype)!=dtype:
            raise ValueError('Arraydtype/dimension mismatch')
    if np.any(arrays['dosage']>3):
        raise ValueError('Dosageliteral0..3 contract violated')
    statuses=validate_states(report['statuses'],sites,arrays['dosage'])
    if statuses!=report['statusCounts'] or len(bound['checkpoints'])!=23770 or any(bound['checkpoints'][row]!=state for row,state in enumerate(report['statuses'])):
        raise ValueError('Checkpoint/report exactsitefidelity mismatch')
    qc={}
    for field in ('GP','PL','AD'):
        values,mask=arrays[field],arrays[field+'-mask']
        if np.any(mask>4):
            raise ValueError('Unknownmask code')
        counts=collections.Counter()
        for begin in range(0,23770,256):
            selected_mask=mask[begin:begin+256]
            selected_values=values[begin:begin+256]
            valid=selected_mask==0
            if field=='GP':
                if np.any(~np.isfinite(selected_values[valid])) or np.any((selected_values[valid]<0)|(selected_values[valid]>1)):
                    raise ValueError('ValidGPcell nonfinite/outofrange')
                complete=np.all(valid,axis=2)
                if np.any(np.abs(selected_values.sum(axis=2,dtype=np.float64)[complete]-1)>.001):
                    raise ValueError('ValidcompleteGP simplexcontradiction')
            elif np.any(selected_values[valid]<0):
                raise ValueError('Validcallerinteger negative')
            for code in range(5):
                counts[str(code)]+=int(np.count_nonzero(selected_mask==code))
            counts['completeSampleVectors']+=int(np.count_nonzero(np.all(valid,axis=2)))
        qc[field]=dict(counts)
    caller_comparison={name:collections.Counter() for name in ('all-public','America-metadata22')}
    america=[index for index,row in enumerate(public['samples']) if row['region']=='America']
    if len(america)!=22:
        raise ValueError('DeclaredAmerica-metadata22identity mismatch')
    for begin in range(0,23770,256):
        stop=min(begin+256,23770)
        for name,indices in (('all-public',slice(None)),('America-metadata22',america)):
            kwargs={'dosage':arrays['dosage'][begin:stop][:,indices]}
            for field in ('PL','AD','GP'):
                kwargs[field.lower()]=arrays[field][begin:stop][:,indices,:]
                kwargs[field.lower()+'_mask']=arrays[field+'-mask'][begin:stop][:,indices,:]
            caller_comparison[name].update(caller_qc(**kwargs))
    verified_bytes=0
    pilot_dir=ROOT/'ancestry-mixture-sgdp-transport16-v2'
    if sha(pilot_dir/'pilot.json')!='d755b0f8fc3f5cde010cb1c71a3171596963208be6699e4a7db6a5082cb29e62':
        raise ValueError('Originalphysicalpilot reportidentity mismatch')
    pilot=json.loads((pilot_dir/'pilot.json').read_bytes())
    pilot_ranges={f'1:{row["start"]}:{row["end"]}':row for row in pilot['ranges']}
    for entry in bound['receipts'].values():
        parent=pathlib.Path(entry['externalDirectory']).resolve() if 'externalDirectory' in entry else directory
        path=parent/entry['file']
        if parent not in (directory,ROOT.resolve()/'ancestry-mixture-sgdp-transport16-v2') or path.resolve().parent!=parent or path.stat().st_size!=entry['bytes'] or sha(path)!=entry['sha256']:
            raise ValueError('Rawrange bytes/SHA/path mismatch')
        if 'externalDirectory' in entry:
            original=pilot_ranges.get(entry['key'])
            if original is None or any(original[key]!=entry[key] for key in ('sha256','etag','bytes','file')):
                raise ValueError('Cachedreceipt contradicts originalphysicalpilot')
        verified_bytes+=entry['bytes']
    result={'schema':'biolens-sgdp-independent-extraction-audit/1','structuralAuditPassed':True,
            'sites':23770,'publicSamples':278,'statusCounts':statuses,'checkpointSiteMatches':23770,
            'rawReceiptsVerified':len(bound['receipts']),'rawBytesSHAverified':verified_bytes,
            'plannedRangeMissingExtra':0,
            'aggregateRequests':bound['requests'],'aggregateChargedBytes':bound['chargedBytes'],
            'maximumOutstandingReservations':bound['maximumOutstandingReservations'],'callerImputedFieldQC':qc,
            'callerVsImputedObservations':{name:dict(counts) for name,counts in caller_comparison.items()},
            'callerComparisonScope':'PLNumberGbiallelicdiploid00/01/11; PL20AD10/GPpoint9 are prior exploratorydiagnostics, not fittedvalidationthresholds or truth',
            'dosageCounts':{str(code):int(np.count_nonzero(arrays['dosage']==code)) for code in range(4)},
            'reportSha256':sha(report_path),'journalSha256':sha(directory/'journal.jsonl'),
            'planSha256':PLAN_SHA,'elapsedSeconds':time.monotonic()-started,
            'scientificallyValidatedReference':False,'ancestryModelValidated':False,'finalTestEvaluated':False,
            'responseEvidenceScope':'Immutableproducer validates206/ContentRange/ETag; journal storespinnedURL/ETag/bodySHA but not verbatimHTTPresponseheaders',
            'limits':'Structural/QCobservations only; no thresholdfit, kinship, pureancestry or imputationgoldtruth claim'}
    with output.open('x') as target:
        json.dump(result,target,indent=2,allow_nan=False)
    print(json.dumps(result),flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    for name in ('directory','reference','output'):
        parser.add_argument(name,type=pathlib.Path)
    args=parser.parse_args()
    audit(args.directory,args.reference,args.output)
