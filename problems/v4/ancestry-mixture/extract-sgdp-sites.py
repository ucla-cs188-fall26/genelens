"""Author-only until explicit GO: fixed23770 public-SGDP locus extraction.

Raw payloads/derived arrays stay in one verified D archive. No fit or kinship.
"""
import argparse
import collections
import hashlib
import http.client
import importlib.util
import json
import os
import pathlib
import shutil
import struct
import subprocess
import sys
import threading
import time
import numpy as np

HERE = pathlib.Path(__file__).parent
ROOT = pathlib.Path('D:/BioLens-Verification-Archive')
NAME = 'ancestry-mixture-sgdp-full23770-v1'
PLAN_SHA256 = '9287468a260a31406798e4e4969d40f04095b989ffa90d3cfa1d976f2a4a705d'


class PinnedTransport:
    """One persistent TLS connection, no redirects or implicit scientific retry."""
    def __init__(self, connection=None):
        self.connection=connection or http.client.HTTPSConnection('sharehost.hms.harvard.edu',timeout=30)

    def fetch(self, chromosome, start, end, etag, total):
        if chromosome not in tuple(map(str,range(1,23))) or type(start) is not int or type(end) is not int or not 0<=start<=end<total or end-start+1>262144:
            raise ValueError('Pinnedrange bounds')
        path=f'/genetics/reich_lab/sgdp/phased_data2021/chr.sgdp.pub.{chromosome}.bcf'
        self.connection.request('GET',path,headers={'Range':f'bytes={start}-{end}','If-Match':etag,'Accept-Encoding':'identity'})
        response=self.connection.getresponse()
        try:
            if response.status!=206 or response.getheader('ETag')!=etag or response.getheader('Content-Range')!=f'bytes {start}-{end}/{total}':
                raise ValueError('Pinned206/ETag/total/source contract')
            raw=response.read(end-start+2)
            if len(raw)!=end-start+1:
                raise ValueError('Range length mismatch')
            return raw
        finally:
            response.close()

    def close(self):
        self.connection.close()


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name,HERE/filename)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def validate_destination(destination):
    resolved = destination.resolve()
    if resolved.drive.upper() != 'D:' or resolved.parent != ROOT.resolve() or resolved.name != NAME:
        raise ValueError('Only exact authorized D-only output directory allowed')
    if shutil.disk_usage(resolved.parent).free < 12*1024**3:
        raise ValueError('Need12GiB free D space before extraction/resume')
    return resolved


def field_arrays(field, width, dtype):
    """Explicit masks:0valid,1missing,2vectorpadding,3fieldabsent,4invalidshape."""
    data=np.full((278,width),np.nan if dtype=='float32' else -2147483648,dtype=dtype)
    mask=np.full((278,width),3,dtype=np.uint8)
    if field is None:
        return data,mask
    if len(field['values'])!=278 or (dtype=='float32' and field['kind']!=5) or (dtype=='int32' and field['kind'] not in (1,2,3)):
        raise ValueError('FORMAT type/sample contract violated')
    for sample,values in enumerate(field['values']):
        if len(values)>width:
            mask[sample,:]=4
            continue
        mask[sample,:]=2
        if not values or all(value is None for value in values):
            mask[sample,:]=1
            continue
        for index,value in enumerate(values):
            if value is None:
                mask[sample,index]=1
            elif dtype=='int32' and (type(value) is not int or value<0):
                mask[sample,index]=4
            elif dtype=='float32' and not 0<=value<=1:
                mask[sample,index]=4
            else:
                data[sample,index]=value
                mask[sample,index]=0
        if dtype=='float32' and not np.any(mask[sample]) and abs(float(data[sample].sum(dtype=np.float64))-1)>.001:
            mask[sample,:]=4
    return data,mask


class Journal:
    def __init__(self,path,resume,header):
        self.events=[]
        self.lock=threading.Lock()
        if resume:
            raw=path.read_bytes()
            if not raw.endswith(b'\n'):
                raise ValueError('Truncated journal requires explicit forensic repair; no silent truncate')
            self.events=[json.loads(line) for line in raw.splitlines()]
            if not self.events or self.events[0]!=header:
                raise ValueError('Resume source/invocation identity mismatch')
        self.stream=path.open('a' if resume else 'x')
        if not resume:
            self.append(header)

    def append(self,event):
        with self.lock:
            self.stream.write(json.dumps(event,allow_nan=False)+'\n')
            self.stream.flush()
            os.fsync(self.stream.fileno())
            self.events.append(event)


def worker(args):
    destination=validate_destination(args.destination)
    if args.resume:
        if not destination.is_dir():
            raise ValueError('Explicit resume requires existingowned archive')
    else:
        destination.mkdir()  # No implicit overwrite/restart.
    plan_path=HERE/'sgdp-autosomal-index-header-v1'/'plan.json'
    plan=json.loads(plan_path.read_bytes())
    if hashlib.sha256(plan_path.read_bytes()).hexdigest()!=PLAN_SHA256:
        raise ValueError('Immutableauthorizedautosomeplan SHA mismatch')
    sites=(args.reference/'GRCH37.sites').read_text().splitlines()
    if len(sites)!=23770 or hashlib.sha256((args.reference/'GRCH37.sites').read_bytes()).hexdigest()!=plan['sitesSha256'] or plan['state']!='complete-index-header-plan':
        raise ValueError('Fixed23770 plan/site identity mismatch')
    bcf,streaming,authority=load('bcf','bcf-marker.py'),load('streaming','probe-sgdp-coverage20.py'),load('authority','audit-sgdp-header.py')
    prior_path=HERE/'sgdp-public-probe-v2'
    prior=json.loads((prior_path/'probe.json').read_bytes())
    public=json.loads((HERE/'sgdp-public-header-authority-v2.json').read_bytes())
    samples=prior['header']['samples']
    if hashlib.sha256((prior_path/'probe.json').read_bytes()).hexdigest()!=public['probeSha256'] or hashlib.sha256((prior_path/'metadata.txt').read_bytes()).hexdigest()!=public['metadataSha256']:
        raise ValueError('Pinnedpublicpermission/headerproof SHA mismatch')
    if authority.audit((prior_path/'metadata.txt').read_bytes(),samples)['samples']!=public['samples'] or len(samples)!=278:
        raise ValueError('Exactpublic278 authority required')
    for source in plan['sources']:
        if hashlib.sha256((plan_path.parent/source['file']).read_bytes()).hexdigest()!=source['sha256']:
            raise ValueError('Pinnedheader/index raw SHA mismatch')
    for chromosome in plan['chromosomes']:
        name=chromosome['chromosome']
        decoded=bcf.bgzf_prefix((plan_path.parent/f'chr{name}-header-0.bin').read_bytes())
        if decoded[:5]!=b'BCF\x02\x02':
            raise ValueError('ActualBCF2.2 headeridentity required')
        length=struct.unpack_from('<I',decoded,5)[0]
        text=decoded[9:9+length]
        if len(text)!=length or not text.endswith(b'\0') or text[:-1].decode().splitlines()[-1].split('\t')[9:]!=samples:
            raise ValueError('Actualorderedpublic278 header mismatch')
    header={'kind':'header','schema':'biolens-sgdp-fixed-extraction/1','planSha256':hashlib.sha256(plan_path.read_bytes()).hexdigest(),
            'sitesSha256':plan['sitesSha256'],'extractorSha256':hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(),
            'sampleOrderSha256':hashlib.sha256('\n'.join(samples).encode()).hexdigest(),'priorRequests':157,'priorBytes':35504604,
            'requestCap':45000,'byteCap':8589934592,'wallSeconds':3600}
    header['publicAuthoritySha256']=hashlib.sha256((HERE/'sgdp-public-header-authority-v2.json').read_bytes()).hexdigest()
    header['dependencySha256']={name:hashlib.sha256((HERE/name).read_bytes()).hexdigest() for name in
                               ('bcf-marker.py','sgdp-stream.py','transport-sgdp-v2.py','transport-sgdp-full.py','probe-sgdp-coverage20.py','audit-sgdp-header.py')}
    if (destination/'journal.jsonl').resolve().parent!=destination:
        raise ValueError('Journalpath symlink escape')
    journal=Journal(destination/'journal.jsonl',args.resume,header)
    reserves=[event for event in journal.events if event['kind']=='request-reserved']
    requests=157+len(reserves)
    charged=35504604+sum(event['chargedBytes'] for event in reserves)
    cache={event['key']:event for event in journal.events if event['kind']=='range-complete'}
    if args.pilot_cache:
        pilot_dir=args.pilot_cache.resolve()
        if pilot_dir.drive.upper()!='D:' or pilot_dir.parent!=ROOT.resolve() or pilot_dir.name!='ancestry-mixture-sgdp-transport16-v2':
            raise ValueError('Only exactauthorizedDpilotcache allowed')
        pilot=json.loads((pilot_dir/'pilot.json').read_bytes())
        if pilot['state']!='complete16-fixed-transport-pilot' or pilot['planSha256']!=header['planSha256']:
            raise ValueError('Pilotcache scope mismatch')
        for entry in pilot['ranges']:
            key=f'1:{entry["start"]}:{entry["end"]}'
            if key not in cache:
                adopted={'kind':'range-complete','key':key,'file':entry['file'],'externalDirectory':str(pilot_dir),
                         'bytes':entry['bytes'],'sha256':entry['sha256'],'etag':entry['etag'],
                         'url':'https://sharehost.hms.harvard.edu/genetics/reich_lab/sgdp/phased_data2021/chr.sgdp.pub.1.bcf'}
                journal.append(adopted)
                cache[key]=adopted
    def cached_path(entry):
        parent=pathlib.Path(entry['externalDirectory']).resolve() if 'externalDirectory' in entry else destination
        if parent not in (destination,ROOT.resolve()/'ancestry-mixture-sgdp-transport16-v2') or pathlib.Path(entry['file']).name!=entry['file']:
            raise ValueError('Cachepath ownership escape')
        path=parent/entry['file']
        if path.resolve().parent!=parent:
            raise ValueError('Cachefile symlink escape')
        return path
    for entry in cache.values():
        raw=cached_path(entry).read_bytes()
        if len(raw)!=entry['bytes'] or hashlib.sha256(raw).hexdigest()!=entry['sha256']:
            raise ValueError('Resume rawcache corruption; no new HTTP')
    arrays={}
    shapes={'dosage':((23770,278),'uint8'),'GP':((23770,278,3),'float32'),
            'PL':((23770,278,3),'int32'),'AD':((23770,278,2),'int32'),
            'GP-mask':((23770,278,3),'uint8'),'PL-mask':((23770,278,3),'uint8'),'AD-mask':((23770,278,2),'uint8')}
    derived_bytes=sum(np.prod(shape)*np.dtype(dtype).itemsize for shape,dtype in shapes.values())
    if derived_bytes>512*1024**2:
        raise ValueError('Derivedarray512MiB cap exceeded')
    for name,(shape,dtype) in shapes.items():
        if (destination/(name+'.npy')).resolve().parent!=destination:
            raise ValueError('Derivedarray symlink escape')
        arrays[name]=np.lib.format.open_memmap(destination/(name+'.npy'),mode='w+',dtype=dtype,shape=shape)
        arrays[name][:]=3 if name=='dosage' or name.endswith('-mask') else (np.nan if dtype=='float32' else -2147483648)
    statuses=[{'marker':site,'status':'unresolved','observedAlleles':[]} for site in sites]
    row_lookup={(site.split(':')[0],int(site.split(':')[1])):index for index,site in enumerate(sites)}
    started=time.monotonic()
    physical=load('physical','transport-sgdp-full.py')
    record_stream=load('record-stream','sgdp-stream.py')
    budget=physical.Budget(requests,charged,journal.append)
    transport=physical.Pool(budget)
    def fetch(chromosome,start,end):
        nonlocal requests,charged
        key=f'{chromosome}:{start}:{end}'
        url=f'https://sharehost.hms.harvard.edu/genetics/reich_lab/sgdp/phased_data2021/chr.sgdp.pub.{chromosome}.bcf'
        info=next(row for row in plan['chromosomes'] if row['chromosome']==chromosome)
        if key in cache:
            entry=cache[key]
            if entry['url']!=url or entry['etag']!=info['bcfEtag']:
                raise ValueError('Cached source scope mismatch')
            return cached_path(entry).read_bytes()
        count=end-start+1
        if count>1048576 or time.monotonic()-started>3600:
            raise ValueError('Request/byte/time resource cap')
        if shutil.disk_usage(destination).free<count+1024**3:
            raise ValueError('D free space safety reserve reached')
        raw=transport.fetch(chromosome,start,end,info['bcfEtag'],info['bcfTotalBytes'])
        filename=f'chr{chromosome}-{start}-{end}.bin'
        with (destination/filename).open('xb') as output:
            output.write(raw)
            output.flush()
            os.fsync(output.fileno())
        entry={'kind':'range-complete','key':key,'file':filename,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),
               'url':url,'etag':info['bcfEtag']}
        journal.append(entry)
        cache[key]=entry
        return raw
    try:
        for chromosome in plan['chromosomes']:
            name=chromosome['chromosome']
            csi=bcf.bgzf_prefix((plan_path.parent/f'chr{name}.bcf.csi').read_bytes())
            chromosome_rows=[i for i,site in enumerate(sites) if site.split(':')[0]==name]
            chunks=[]
            marker_chunks={}
            for index in chromosome_rows:
                pairs,_=bcf.point_chunks(csi,int(sites[index].split(':')[1]))
                marker_chunks[index]=pairs
                chunks.extend(pairs)
            for interval_index,(begin,end) in enumerate(chromosome['coalescedIntervalsInclusive']):
                touched=set()
                virtual=[value for value,finish in chunks if value>>16==begin]
                if not virtual:
                    raise ValueError('Missingalignedvirtualstart')
                skip=min(value&65535 for value in virtual)
                last_position=-1
                scanned=0
                def payloads():
                    starts=list(range(begin,end+1,1048576))
                    for batch_start in range(0,len(starts),2):
                        if time.monotonic()-started>3600:
                            raise TimeoutError('1h processbudget')
                        batch=starts[batch_start:batch_start+2]
                        for raw in transport.map(lambda start:fetch(name,start,min(start+1048575,end)),batch):
                            yield raw
                for shared,individual in record_stream.records(payloads(),skip):
                    position,alleles=streaming.site_identity(bcf,shared)
                    if position<last_position:
                        raise ValueError('Nonmonotone chromosome record')
                    last_position=position
                    scanned+=1
                    index=row_lookup.get((name,position))
                    if index is not None:
                        touched.add(index)
                        state=statuses[index]
                        if alleles not in state['observedAlleles']:
                            state['observedAlleles'].append(alleles)
                        if alleles==sites[index].split(':')[2:]:
                            if state['status'] in ('present','present-GT-missing'):
                                raise ValueError('Duplicateexacttarget')
                            state['status']='corrupt-target'
                            parsed=bcf.record(shared,individual,278)
                            gt=parsed['fields'].get(5)
                            if gt is None:
                                next_status='present-GT-missing'
                            else:
                                calls=[bcf.dosage(values,gt['kind']) for values in gt['values']]
                                arrays['dosage'][index]=[3 if value is None else value for value in calls]
                                next_status='present'
                            for key,field,width,dtype in ((7,'GP',3,'float32'),(9,'PL',3,'int32'),(10,'AD',2,'int32')):
                                values,mask=field_arrays(parsed['fields'].get(key),width,dtype)
                                arrays[field][index],arrays[field+'-mask'][index]=values,mask
                            state['status']=next_status
                        elif state['status']=='unresolved':
                            state['status']='allele-mismatch'
                # A range-carry endpoint can leave a partial next record. Only
                # crossing a target with a COMPLETE observed record proves absent.
                for index in chromosome_rows:
                    position=int(sites[index].split(':')[1])
                    pairs=marker_chunks[index]
                    covered=any(begin<=value>>16<=end for value,finish in pairs)
                    if covered and statuses[index]['status']=='unresolved' and last_position>position:
                        statuses[index]['status']='absent'
                        touched.add(index)
                for array in arrays.values():
                    array.flush()
                journal.append({'kind':'interval-complete','chromosome':name,'interval':interval_index,'recordHeaders':scanned,
                                'lastCompletePosition':last_position,'present':sum(state['status']=='present' for state in statuses),
                                'targetStatuses':[{'row':index,**statuses[index]} for index in sorted(touched)]})
                print(json.dumps({'chromosome':name,'interval':interval_index,'requests':budget.requests,'chargedBytes':budget.bytes}),flush=True)
        state='complete-fixed-extraction'
    except Exception as error:
        state='partial-failure'
        journal.append({'kind':'failure','error':str(error)})
        raise
    finally:
        # Join any second in-flight request BEFORE final counters/report and
        # before closing the journal; no late worker can append after footer.
        transport.close()
        for array in arrays.values():
            array.flush()
        report={'schema':'biolens-sgdp-fixed-extraction-report/1','state':locals().get('state','partial-failure'),
                'statuses':statuses,'aggregateRequests':budget.requests,'aggregateChargedBytes':budget.bytes,
                'derivedPayloadBytes':int(derived_bytes),'elapsedSeconds':time.monotonic()-started,
                'sampleOrder':samples,'maskLegend':{'0':'valid','1':'missing','2':'vectorpadding','3':'fieldabsent','4':'invalid'},
                'validatedReference':False,'validatedModel':False,'finalTestEvaluated':False}
        report['statusCounts']=dict(collections.Counter(state['status'] for state in statuses))
        report['allFixedSiteStatusesResolved']=all(state['status'] in ('present','present-GT-missing','allele-mismatch','absent') for state in statuses)
        if report['state']=='complete-fixed-extraction':
            report['arraySha256']={name:hashlib.sha256((destination/(name+'.npy')).read_bytes()).hexdigest() for name in arrays}
        # Each attempt gets a NEW report; prior failure evidence is never replaced.
        attempt=len([event for event in journal.events if event['kind'] in ('failure','footer')])
        with (destination/f'report-attempt-{attempt}.json').open('x') as output:
            json.dump(report,output,indent=2,allow_nan=False)
        journal.append({'kind':'footer','state':report['state'],'attempt':attempt,'statusCount':len(statuses)})
        journal.stream.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('reference',type=pathlib.Path)
    parser.add_argument('destination',type=pathlib.Path)
    parser.add_argument('--extract-fixed-public-sites',action='store_true',required=True)
    parser.add_argument('--resume',action='store_true')
    parser.add_argument('--pilot-cache',type=pathlib.Path)
    parser.add_argument('--worker',action='store_true')
    args=parser.parse_args()
    if args.worker:
        worker(args)
    else:
        validate_destination(args.destination)
        process=subprocess.run([sys.executable,'-B',__file__,*sys.argv[1:],'--worker'],timeout=3600,
                               creationflags=0x08000000 if os.name=='nt' else 0)
        sys.exit(process.returncode)
