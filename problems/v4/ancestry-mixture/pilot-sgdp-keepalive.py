"""Authorized first32 plannedchr1 ranges, persistentTLS timing/CRC only."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import shutil
import time

HERE=pathlib.Path(__file__).parent
ROOT=pathlib.Path('D:/BioLens-Verification-Archive')


def load(name,filename):
    spec=importlib.util.spec_from_file_location(name,HERE/filename)
    result=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def run(destination):
    destination=destination.resolve()
    if destination.drive.upper()!='D:' or destination.parent!=ROOT.resolve() or destination.name!='ancestry-mixture-sgdp-keepalive32-v1' or destination.exists():
        raise ValueError('ExactnewDpilotdirectory required')
    if shutil.disk_usage(destination.parent).free<12*1024**3:
        raise ValueError('Need12GiB free D')
    destination.mkdir()
    extract,streaming,bcf=load('extract','extract-sgdp-sites.py'),load('streaming','probe-sgdp-coverage20.py'),load('bcf','bcf-marker.py')
    plan_path=HERE/'sgdp-autosomal-index-header-v1'/'plan.json'
    plan=json.loads(plan_path.read_bytes())
    chromosome=plan['chromosomes'][0]
    if chromosome['chromosome']!='1' or chromosome['sampleCount']!=278 or not chromosome['sampleOrderSame']:
        raise ValueError('Pinnedchr1/public278 identity')
    for source in plan['sources']:
        if source['file'].startswith('chr1-') or source['file']=='chr1.bcf.csi':
            if hashlib.sha256((plan_path.parent/source['file']).read_bytes()).hexdigest()!=source['sha256']:
                raise ValueError('Pinnedheader/index hash')
    selected=[]
    for interval,(begin,end) in enumerate(chromosome['coalescedIntervalsInclusive']):
        for start in range(begin,end+1,262144):
            selected.append((interval,start,min(start+262143,end)))
            if len(selected)==32:
                break
        if len(selected)==32:
            break
    transport=extract.PinnedTransport()
    events=[]
    started=time.monotonic()
    downloaded=0
    frames_bytes=0
    pending=b''
    previous_interval=None
    with (destination/'journal.jsonl').open('x') as journal:
        try:
            for interval,start,end in selected:
                if time.monotonic()-started>120 or downloaded+end-start+1>8388608:
                    raise ValueError('Pilot2min/8MiB cap')
                if interval!=previous_interval:
                    pending=b''
                request_started=time.monotonic()
                raw=transport.fetch('1',start,end,chromosome['bcfEtag'],chromosome['bcfTotalBytes'])
                elapsed=time.monotonic()-request_started
                downloaded+=len(raw)
                filename=f'chr1-{start}-{end}.bin'
                with (destination/filename).open('xb') as output:
                    output.write(raw)
                pending+=raw
                size=streaming.complete_frames(pending)
                decoded=bcf.bgzf_prefix(pending[:size])
                frames_bytes+=len(decoded)
                pending=pending[size:]
                event={'key':f'1:{start}:{end}','file':filename,'url':'https://sharehost.hms.harvard.edu/genetics/reich_lab/sgdp/phased_data2021/chr.sgdp.pub.1.bcf',
                       'start':start,'end':end,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),
                       'etag':chromosome['bcfEtag'],'seconds':elapsed,'crcCheckedDecodedBytes':len(decoded),
                       'trailingCompressedCarryBytes':len(pending),'interval':interval}
                events.append(event)
                journal.write(json.dumps(event)+'\n')
                journal.flush()
                previous_interval=interval
            state='complete32-fixed-range-pilot'
        except Exception as error:
            state='partial-pilot'
            failure=str(error)
            raise
        finally:
            transport.close()
            latencies=[event['seconds'] for event in events]
            report={'schema':'biolens-sgdp-keepalive32/1','state':state,'error':locals().get('failure'),
                    'planSha256':hashlib.sha256(plan_path.read_bytes()).hexdigest(),'ranges':events,
                    'requests':len(events),'downloadedBytes':downloaded,'elapsedSeconds':time.monotonic()-started,
                    'coldFirstSeconds':latencies[0] if latencies else None,'allRangeSeconds':latencies,
                    'meanRangeSeconds':sum(latencies)/len(latencies) if latencies else None,
                    'projected33960RangeSeconds':sum(latencies)/len(latencies)*33960 if latencies else None,
                    'aggregateRequests':109+len(events),'aggregateDownloadedBytes':16053116+downloaded,
                    'crcCheckedDecodedBytes':frames_bytes,'genotypesDecoded':False,'validatedReference':False,'validatedModel':False}
            with (destination/'pilot.json').open('x') as output:
                json.dump(report,output,indent=2,allow_nan=False)
            print(json.dumps({key:report[key] for key in ('state','requests','downloadedBytes','elapsedSeconds','coldFirstSeconds','meanRangeSeconds','projected33960RangeSeconds')}),flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('destination',type=pathlib.Path)
    parser.add_argument('--pilot-first32-planned-ranges',action='store_true',required=True)
    args=parser.parse_args()
    run(args.destination)
