"""Offline actualv5 raw CRC/site/target-decoder/array-QC CPU pilot; no HTTP."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import time

HERE=pathlib.Path(__file__).parent


def load(name,file):
    spec=importlib.util.spec_from_file_location(name,HERE/file)
    result=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def run(output):
    if output.exists():
        raise ValueError('No pilotoverwrite')
    archive=pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-sgdp-coverage20-v5')
    source=json.loads((archive/'probe.json').read_bytes())
    plan=json.loads((HERE/'sgdp-coverage20-plan-v1.json').read_bytes())
    stream,site,bcf,extract=load('stream','sgdp-stream.py'),load('site','probe-sgdp-coverage20.py'),load('bcf','bcf-marker.py'),load('extract','extract-sgdp-sites.py')
    started=time.monotonic()
    targets={int(row['marker'].split(':')[1]):row['marker'].split(':')[2:] for row in plan['targets']}
    records=matched=0
    for begin,end in plan['coalescedIntervalsInclusive']:
        entries=[entry for entry in source['ranges'] if begin<=entry['start']<=end]
        virtual=[chunk[0] for row in plan['targets'] for data_bin in row['dataBins'] for chunk in data_bin['chunks'] if chunk[0]>>16==begin]
        skip=min(value&65535 for value in virtual)
        def payloads():
            for entry in entries:
                raw=(archive/entry['file']).read_bytes()
                if hashlib.sha256(raw).hexdigest()!=entry['sha256']:
                    raise ValueError('PinnedrawSHA mismatch')
                yield raw
        for shared,individual in stream.records(payloads(),skip):
            records+=1
            position,alleles=site.site_identity(bcf,shared)
            if position in targets and alleles==targets[position]:
                parsed=bcf.record(shared,individual,278)
                calls=[bcf.dosage(value,parsed['fields'][5]['kind']) for value in parsed['fields'][5]['values']]
                for key,width,dtype in ((7,3,'float32'),(9,3,'int32'),(10,2,'int32')):
                    extract.field_arrays(parsed['fields'].get(key),width,dtype)
                matched+=1
            if time.monotonic()-started>120:
                raise TimeoutError('OfflineCPU2mincap')
    elapsed=time.monotonic()-started
    byte_count=sum(entry['bytes'] for entry in source['ranges'])
    result={'schema':'biolens-sgdp-stream-actual-CPU-pilot/1','actualRawSha256':hashlib.sha256((archive/'probe.json').read_bytes()).hexdigest(),
            'recordHeaders':records,'exactTargetFieldsDecoded':matched,'bytesRead':byte_count,'elapsedSeconds':elapsed,
            'projectedSecondsByFullTargetCount':elapsed/matched*23770,
            'projectedSecondsByFullRawBytes':elapsed/byte_count*7618709352,
            'includes':'Dread/SHA, perframeCRC, sites, exacttargetBCFtypedfields, dosage and GP/PL/AD explicitmask conversion',
            'excludes':'network, fullarraydiskflush, wholepaneljournal, finalhashing; pilotprojection not fullthroughputproof',
            'httpRequests':0,'validatedReference':False,'validatedModel':False}
    if records!=source['recordHeadersScanned'] or matched!=19:
        raise ValueError('Exactv5census mismatch')
    with output.open('x') as target:
        json.dump(result,target,indent=2,allow_nan=False)
    print(json.dumps(result))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=pathlib.Path)
    args=parser.parse_args()
    run(args.output)
