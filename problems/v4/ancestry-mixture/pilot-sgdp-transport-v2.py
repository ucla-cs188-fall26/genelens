"""Separate first16 fixedcoalesced1MiB spans, twoTLS,2min wall pilot."""
import argparse
import hashlib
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

HERE=pathlib.Path(__file__).parent
ROOT=pathlib.Path('D:/BioLens-Verification-Archive')


def load(name,file):
    spec=importlib.util.spec_from_file_location(name,HERE/file)
    result=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def crc_frames(raw,bcf,streaming):
    whole=streaming.complete_frames(raw)
    offset,decoded=0,0
    while offset<whole:
        extra_length=struct.unpack_from('<H',raw,offset+10)[0]
        extra=bcf.Reader(raw[offset+12:offset+12+extra_length])
        size=None
        while extra.pos<len(extra.raw):
            name=extra.take(2)
            length=extra.unpack('<H')[0]
            value=extra.take(length)
            if name==b'BC' and length==2:
                size=struct.unpack('<H',value)[0]+1
        if size is None:
            raise ValueError('MissingBGZFsize')
        decoded+=len(bcf.bgzf_prefix(raw[offset:offset+size],maximum=65536))
        offset+=size
    return decoded,raw[whole:]


def run(destination):
    destination=destination.resolve()
    if destination.drive.upper()!='D:' or destination.parent!=ROOT.resolve() or destination.name!='ancestry-mixture-sgdp-transport16-v2' or destination.exists():
        raise ValueError('ExactnewDpilotdirectoryrequired')
    if shutil.disk_usage(destination.parent).free<12*1024**3:
        raise ValueError('Need12GiB Dfree')
    destination.mkdir()
    transport,bcf,streaming=load('transport','transport-sgdp-v2.py'),load('bcf','bcf-marker.py'),load('streaming','probe-sgdp-coverage20.py')
    plan_path=HERE/'sgdp-autosomal-index-header-v1'/'plan.json'
    plan=json.loads(plan_path.read_bytes())
    chromosome=plan['chromosomes'][0]
    for source in plan['sources']:
        if source['file'].startswith('chr1-') or source['file']=='chr1.bcf.csi':
            if hashlib.sha256((plan_path.parent/source['file']).read_bytes()).hexdigest()!=source['sha256']:
                raise ValueError('Pinnedheader/indexSHA')
    selected=[]
    for interval,(begin,end) in enumerate(chromosome['coalescedIntervalsInclusive']):
        for start in range(begin,end+1,1048576):
            selected.append({'interval':interval,'start':start,'end':min(start+1048575,end)})
            if len(selected)==16:
                break
        if len(selected)==16:
            break
    with (destination/'selection.json').open('x') as output:
        json.dump({'selection':'FIRST16 originalplannedchr1coalescedspans <=1MiB, frozenBEFOREGET','spans':selected},output,indent=2)
        output.flush()
        os.fsync(output.fileno())
    lock=threading.Lock()
    started=time.monotonic()
    with (destination/'journal.jsonl').open('x') as journal:
        def append(event):
            with lock:
                journal.write(json.dumps(event)+'\n')
                journal.flush()
                os.fsync(journal.fileno())
        budget=transport.Budget(141,23491865,append,request_cap=157,byte_cap=23491865+16777216)
        pool=transport.Pool(budget)
        events=[]
        failure=None
        try:
            def get(task):
                if time.monotonic()-started>120:
                    raise TimeoutError('2minpilotcap')
                before=time.monotonic()
                raw=pool.fetch('1',task['start'],task['end'],chromosome['bcfEtag'],chromosome['bcfTotalBytes'])
                elapsed=time.monotonic()-before
                filename=f'chr1-{task["start"]}-{task["end"]}.bin'
                with (destination/filename).open('xb') as output:
                    output.write(raw)
                    output.flush()
                    os.fsync(output.fileno())
                event={**task,'file':filename,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),
                       'etag':chromosome['bcfEtag'],'seconds':elapsed}
                append({'kind':'range-complete',**event})
                return event,raw
            results=pool.map(get,selected)
            pending=b''
            previous_interval=None
            for event,raw in results:
                if event['interval']!=previous_interval:
                    pending=b''
                decoded,pending=crc_frames(pending+raw,bcf,streaming)
                event.update({'crcCheckedDecodedBytes':decoded,'trailingCompressedCarryBytes':len(pending)})
                events.append(event)
                previous_interval=event['interval']
            state='complete16-fixed-transport-pilot'
        except Exception as error:
            failure=str(error)
            state='partial-pilot'
            raise
        finally:
            pool.close()
            elapsed=time.monotonic()-started
            total_bytes=sum(event['bytes'] for event in events)
            total_ranges=sum(sum((end-begin+1048576)//1048576 for begin,end in row['coalescedIntervalsInclusive']) for row in plan['chromosomes'])
            # Actual concurrent wall-per-byte and wall-per-request projections,
            # not a fictitious division of per-request latency by two.
            report={'schema':'biolens-sgdp-transport16-v2/1','state':state,'error':failure,'ranges':events,
                    'planSha256':hashlib.sha256(plan_path.read_bytes()).hexdigest(),'requests':budget.requests-141,
                    'downloadedBytes':total_bytes,'elapsedSeconds':elapsed,'allRangeSeconds':[event['seconds'] for event in events],
                    'aggregateRequests':budget.requests,'aggregateChargedBytes':budget.bytes,'connectionCount':len(pool.connections),
                    'planned1MiBRangeCount':total_ranges,'projectedWallByBytes':elapsed/total_bytes*plan['plannedFullChunkCarryBytes'] if total_bytes else None,
                    'projectedWallByRequests':elapsed/len(events)*total_ranges if events else None,
                    'genotypesDecoded':False,'validatedReference':False,'validatedModel':False}
            with (destination/'pilot.json').open('x') as output:
                json.dump(report,output,indent=2,allow_nan=False)
            print(json.dumps({key:report[key] for key in ('state','requests','downloadedBytes','elapsedSeconds','connectionCount','planned1MiBRangeCount','projectedWallByBytes','projectedWallByRequests')}),flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('destination',type=pathlib.Path)
    parser.add_argument('--pilot-first16-coalesced-spans',action='store_true',required=True)
    parser.add_argument('--worker',action='store_true')
    args=parser.parse_args()
    if args.worker:
        run(args.destination)
    else:
        completed=subprocess.run([sys.executable,'-B',__file__,*sys.argv[1:],'--worker'],timeout=120,
                                 creationflags=0x08000000 if os.name=='nt' else 0)
        sys.exit(completed.returncode)
