"""Authorized INDEX/HEADER-only SGDP transport and offline full-marker cost plan."""
import argparse
import hashlib
import importlib.util
import json
import pathlib
import struct
import time
import urllib.request

HERE = pathlib.Path(__file__).parent
BASE = 'https://sharehost.hms.harvard.edu/genetics/reich_lab/sgdp/phased_data2021/'


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE/file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def run(reference, destination):
    if destination.exists():
        raise ValueError('No acquisition evidence overwrite')
    destination.mkdir()
    bcf, authority = load('bcf','bcf-marker.py'), load('authority','audit-sgdp-header.py')
    prior = json.loads((HERE/'sgdp-public-probe-v2'/'probe.json').read_bytes())
    approved = json.loads((HERE/'sgdp-public-header-authority-v2.json').read_bytes())
    samples = prior['header']['samples']
    metadata = (HERE/'sgdp-public-probe-v2'/'metadata.txt').read_bytes()
    if authority.audit(metadata,samples)['samples'] != approved['samples'] or len(samples) != 278:
        raise ValueError('Public278 authority mismatch')
    sites = (reference/'GRCH37.sites').read_text().splitlines()
    if len(sites) != 23770:
        raise ValueError('Original23770 locus census required')
    requests, downloaded, started = 65,12653424,time.monotonic()
    report = {'schema':'biolens-sgdp-autosomal-index-header-plan/1','sources':[],'chromosomes':[],
              'genotypePayloadsExtracted':False,'validatedReference':False,'validatedModel':False,
              'sitesSha256':hashlib.sha256((reference/'GRCH37.sites').read_bytes()).hexdigest()}
    def fetch(filename,url,start=None,end=None):
        nonlocal requests,downloaded
        maximum = 1048576 if start is None else end-start+1
        if time.monotonic()-started > 1200 or requests >= 180 or downloaded+maximum > 33554432 or (start is not None and maximum > 262144):
            raise ValueError('Authorized180HTTP/32MiB/20min bounds exhausted')
        requests += 1
        headers={'Accept-Encoding':'identity'}
        if start is not None:
            headers['Range']=f'bytes={start}-{end}'
        with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=30) as response:
            if response.geturl()!=url:
                raise ValueError('Unapproved redirect')
            if start is None:
                if response.status != 200:
                    raise ValueError('CSI requires200 boundedindex')
            elif response.status != 206 or not response.headers.get('Content-Range','').startswith(f'bytes {start}-{end}/'):
                raise ValueError('Exact206 required; NO fullBCF fallback')
            raw=response.read(maximum+1)
            downloaded += len(raw)
            if len(raw)>maximum or (start is not None and len(raw)!=maximum):
                raise ValueError('Body length/budget violated')
            entry={'file':filename,'url':url,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),
                   'etag':response.headers.get('ETag'),'contentRange':response.headers.get('Content-Range')}
            with (destination/filename).open('xb') as stream:
                stream.write(raw)
            report['sources'].append(entry)
            return raw,entry
    try:
        for chromosome in range(1,23):
            name=str(chromosome)
            url=BASE+f'chr.sgdp.pub.{name}.bcf'
            index,index_source=fetch(f'chr{name}.bcf.csi',url+'.csi')
            decoded_index=bcf.bgzf_prefix(index)
            compressed=b''
            first_source=None
            for part in range(4):
                raw,source=fetch(f'chr{name}-header-{part}.bin',url,part*65536,(part+1)*65536-1)
                if first_source is None:
                    first_source=source
                elif source['etag'] != first_source['etag'] or source['contentRange'].split('/')[-1] != first_source['contentRange'].split('/')[-1]:
                    raise ValueError('Header source changed acrossrangecarry')
                compressed += raw
                decoded=bcf.bgzf_prefix(compressed)
                if decoded[:5] != b'BCF\x02\x02' or len(decoded)<9:
                    raise ValueError('RequireBCF2.2 magic')
                length=struct.unpack_from('<I',decoded,5)[0]
                if length > 1048576:
                    raise ValueError('Header text bound')
                if len(decoded)<9+length:
                    continue
                header=decoded[9:9+length]
                if not header.endswith(b'\0'):
                    raise ValueError('Header termination')
                text=header[:-1].decode('utf-8')
                observed=next(line for line in text.splitlines() if line.startswith('#CHROM')).split('\t')[9:]
                if observed != samples or authority.audit(metadata,observed)['samples'] != approved['samples']:
                    raise ValueError('Chromosome publicsample order differs')
                contigs=[line for line in text.splitlines() if line.startswith('##contig=')]
                if contigs != [f'##contig=<ID={name},IDX=0>']:
                    raise ValueError('Unexpected chromosome contig contract')
                break
            else:
                raise ValueError('Header incompletewithin4x64KiB')
            loci=[row for row in sites if row.split(':')[0]==name]
            chunks,uncovered=[],[]
            total=int(first_source['contentRange'].split('/')[-1])
            for marker in loci:
                pairs,bins=bcf.point_chunks(decoded_index,int(marker.split(':')[1]))
                if not pairs:
                    uncovered.append(marker)
                chunks.extend((begin>>16,min(total-1,(end>>16)+65535)) for begin,end in pairs)
            merged=[]
            for begin,end in sorted(set(chunks)):
                if merged and begin<=merged[-1][1]+1:
                    merged[-1][1]=max(merged[-1][1],end)
                else:
                    merged.append([begin,end])
            byte_count=sum(end-begin+1 for begin,end in merged)
            range_count=sum((end-begin+262144)//262144 for begin,end in merged)
            item={'chromosome':name,'originalLoci':len(loci),'sampleCount':len(observed),'sampleOrderSame':True,
                  'contigs':contigs,'declaredReference':[line for line in text.splitlines() if line.startswith('##reference')],
                  'formatLines':[line for line in text.splitlines() if line.startswith('##FORMAT')],
                  'headerTextSha256':hashlib.sha256(header).hexdigest(),'csiSha256':index_source['sha256'],
                  'bcfEtag':first_source['etag'],'bcfTotalBytes':total,'lociWithoutIndexChunks':uncovered,
                  'coalescedIntervalsInclusive':merged,'fullChunkCarryBytes':byte_count,
                  'max256KiBRangeCount':range_count}
            report['chromosomes'].append(item)
            print(json.dumps({'chromosome':name,'loci':len(loci),'plannedBytes':byte_count,'plannedRanges':range_count}),flush=True)
        report['state']='complete-index-header-plan'
    except Exception as error:
        report.update({'state':'rejected-partial-plan','error':str(error)})
        raise
    finally:
        report.update({'aggregateRequests':requests,'aggregateDownloadedBytes':downloaded,'elapsedSeconds':time.monotonic()-started,
                       'plannedFullChunkCarryBytes':sum(row['fullChunkCarryBytes'] for row in report['chromosomes']),
                       'planned256KiBRangeCount':sum(row['max256KiBRangeCount'] for row in report['chromosomes']),
                       'limitations':'Index overlap is NOT allele/genotype equivalence; no absenceREF, pureNative or imputationgold claim; full acquisition/fit needs separateauthorization'})
        with (destination/'plan.json').open('x') as stream:
            json.dump(report,stream,indent=2,allow_nan=False)
        print(json.dumps({key:report.get(key) for key in ('state','error','aggregateRequests','aggregateDownloadedBytes','elapsedSeconds','plannedFullChunkCarryBytes','planned256KiBRangeCount')}),flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('reference',type=pathlib.Path)
    parser.add_argument('destination',type=pathlib.Path)
    parser.add_argument('--index-header-only',action='store_true',required=True)
    args=parser.parse_args()
    run(args.reference,args.destination)
