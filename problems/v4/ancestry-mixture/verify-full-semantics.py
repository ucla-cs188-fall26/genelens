"""Inert independent streaming artifact verifier; no decoding or model fitting.

Checks declared producer receipts against pinned expected identities. Absence
constraints are receipt assertions bound to arrays, NOT independent call truth.
Real intake remains blocked until root accepts actual evidence and protocol.
"""
import collections
import hashlib
import json
import pathlib
import re
import gzip
import struct
import math

SHA=re.compile(r'^[0-9a-f]{64}$')
ARTIFACTS={'comparisons','outcomes','sourceReceipts','intervals','shards'}
ARRAYS={'dosage','GP','PL','AD','GP-mask','PL-mask','AD-mask'}


def integer(value,low=0,high=None):
    if type(value) is not int or value<low or high is not None and value>high:
        raise ValueError('Literal bounded count required')
    return value


def hashword(value):
    if type(value) is not str or not SHA.fullmatch(value): raise ValueError('Literal SHA256 required')
    return value


def stream(root,name,receipt):
    if type(receipt) is not dict or set(receipt)!={'file','sha256','bytes','records'} or receipt['file']!=name+'.jsonl':
        raise ValueError('Exact bounded artifact receipt required')
    caps={'sourceReceipts':45000,'intervals':23770,'outcomes':23770,'comparisons':23770,'shards':23770}
    integer(receipt['bytes'],0,1024**3); integer(receipt['records'],0,caps[name]); hashword(receipt['sha256'])
    path=root/receipt['file']
    if path.resolve().parent!=root.resolve() or path.is_symlink(): raise ValueError('Artifact path escape')
    digest=hashlib.sha256(); total=count=0
    with path.open('rb') as source:
        while True:
            raw=source.readline(2000001)
            if not raw: break
            if len(raw)>2000000 or not raw.endswith(b'\n'): raise ValueError('Bounded complete JSONL row required')
            digest.update(raw); total+=len(raw); count+=1
            if total>receipt['bytes'] or count>receipt['records']: raise ValueError('Artifact receipt overflow')
            row=json.loads(raw)
            if type(row) is not dict: raise ValueError('Literal artifact object required')
            yield row
    if total!=receipt['bytes'] or count!=receipt['records'] or digest.hexdigest()!=receipt['sha256']:
        raise ValueError('Artifact hash/size/count mismatch')


def verify(root,report,markers,samples,pins,semantic_producer,chromosome_sources):
    root=pathlib.Path(root)
    if type(markers) is not list or len(markers)!=23770 or len(set(markers))!=23770 or any(type(v) is not str for v in markers):
        raise ValueError('Exact original marker order required')
    if type(samples) is not list or len(samples)!=278 or len(set(samples))!=278 or any(type(v) is not str or not v for v in samples):
        raise ValueError('Exact public sample order required')
    if report.get('schema')!='biolens-sgdp-independent-semantics/1' or report.get('stage')!='full23770' or report.get('status')!='passed' or report.get('completeIndependentSemanticComparison') is not True:
        raise ValueError('Only complete full-stage evidence can be considered')
    for key,count in [('allTargetCount',23770),('plannedTargetCount',23770),('completedTargetCount',23770),('allPublicSampleCount',278)]:
        if integer(report.get(key))!=count: raise ValueError('Full identity count mismatch')
    if report.get('sampleOrder')!=samples or report.get('sampleOrderSha256')!=hashlib.sha256('\n'.join(samples).encode()).hexdigest():
        raise ValueError('Public sample identity/order mismatch')
    if report.get('scope')!='opaque-record-genotype-semantics' or report.get('independentRecordSelection') is not False or report.get('independentAbsenceCensus') is not False:
        raise ValueError('Misrepresented verification scope')
    if any(report.get(key) is not False for key in ('scientificallyValidatedReference','ancestryModelValidated','finalTestEvaluated')) or type(report.get('newHttpRequests')) is not int or report['newHttpRequests']!=0:
        raise ValueError('Invalid scientific/network claim')
    if report.get('limits')!={'selectedInputBytes':10*1024**3,'newOutputBytes':1024**3,'seconds':3600} or any(type(v) is not int for v in report['limits'].values()): raise ValueError('Wrong stage limits')
    integer(report.get('sourceBytesRead'),0,10*1024**3)
    elapsed=report.get('elapsedSeconds')
    if type(elapsed) not in (int,float) or not math.isfinite(elapsed) or not 0<=elapsed<=3600 or report.get('scientificDecodeStarted') is not True:
        raise ValueError('Invalid completion resource/decode evidence')
    if report.get('sourcePins')!=pins or set(report.get('derivedArraySha256',{}))!=ARRAYS:
        raise ValueError('Missing pinned array/source contract')
    for key in ('derivedArraySha256','markerOrderSha256','publicAuthoritySha256'):
        if report.get(key)!=pins[key]: raise ValueError('Source pin mismatch')
    for value in report['derivedArraySha256'].values(): hashword(value)
    for key in ('producerSourceSha256','pilotDependencySha256','decoderSourceSha256','nativeAcquisitionReportSha256','nativeDLLSha256'):
        if report.get(key)!=semantic_producer[key]: raise ValueError('Unpinned semantic dependency')
        hashword(report[key])
    if set(report.get('artifacts',{}))!=ARTIFACTS: raise ValueError('Incomplete artifact set')
    if sum(integer(v['bytes']) for v in report['artifacts'].values())>1024**3: raise ValueError('Combined artifact bound')
    receipts={}
    for row in stream(root,'sourceReceipts',report['artifacts']['sourceReceipts']):
        key=row.get('key')
        if type(key) is not str or not re.fullmatch(r'(?:[1-9]|1\d|2[0-2]):\d+:\d+',key) or key in receipts:
            raise ValueError('Duplicate/foreign physical receipt')
        chrom,begin,end=key.split(':'); begin,end=int(begin),int(end)
        if begin>end or integer(row.get('bytes'))!=end-begin+1: raise ValueError('Physical byte range mismatch')
        hashword(row.get('sha256'))
        authority=chromosome_sources[chrom]
        if row.get('url')!=authority['url'] or row.get('etag')!=authority['etag'] or end>=authority['bytes']:
            raise ValueError('Foreign source URL/ETag/range')
        receipts[key]=row
    intervals={}
    for row in stream(root,'intervals',report['artifacts']['intervals']):
        identifier=integer(row.get('id'))
        if identifier in intervals: raise ValueError('Duplicate interval')
        begin,end=integer(row.get('virtualBegin')),integer(row.get('virtualEnd'))
        if not begin<end or row.get('physicalStart')!=begin>>16 or row.get('firstFrameSkip')!=begin&65535:
            raise ValueError('Inconsistent virtual/physical interval')
        upper=integer(row.get('physicalEndInclusive'))
        if not end>>16<=upper<=(end>>16)+65535: raise ValueError('Invalid carry extent')
        keys=row.get('usedReceiptKeys'); rows=row.get('affectedTargetRows')
        if type(keys) is not list or keys!=sorted(set(keys)) or not keys or any(key not in receipts or key.split(':')[0]!=row.get('chromosome') for key in keys):
            raise ValueError('Foreign receipt interval join')
        if type(rows) is not list or len(set(rows))!=len(rows): raise ValueError('Duplicate interval targets')
        for index in rows:
            integer(index,0,23769)
            if markers[index].split(':')[0]!=row.get('chromosome'): raise ValueError('Foreign interval target')
        covered=integer(row.get('physicalStart'))
        for key in sorted(keys,key=lambda key:int(key.split(':')[1])):
            _,lo,hi=key.split(':'); lo,hi=int(lo),int(hi)
            if lo>covered: raise ValueError('Physical receipt coverage gap')
            covered=max(covered,hi+1)
        if covered<=upper: raise ValueError('Incomplete physical receipt extent')
        intervals[identifier]=row
    dependent_covered={index for interval in intervals.values() for index in interval['affectedTargetRows']}
    outcomes={}; statuses=collections.Counter()
    for row in stream(root,'outcomes',report['artifacts']['outcomes']):
        index=integer(row.get('row'),0,23769)
        if index in outcomes or row.get('marker')!=markers[index]: raise ValueError('Duplicate/foreign outcome')
        status=row.get('status')
        if status not in ('selected','absent-by-dependent-cursor'): raise ValueError('Unresolved/mismatched outcome')
        if status=='selected': hashword(row.get('recordSha256'))
        elif row.get('derivedMissingCounts')!={'dosageUnknown':278,'GPfieldAbsentCells':834,'PLfieldAbsentCells':834,'ADfieldAbsentCells':556} or any(type(v) is not int for v in row['derivedMissingCounts'].values()):
            raise ValueError('Unselected missing-array receipt incomplete')
        if status=='absent-by-dependent-cursor' and index not in dependent_covered:
            empty=row.get('emptyCSI')
            chrom=markers[index].split(':')[0]
            if type(empty) is not dict or set(empty)!={'marker','chromosome','csiSha256','chunks'} or empty['marker']!=markers[index] or empty['chromosome']!=chrom or empty['chunks']!=[] or empty['csiSha256']!=chromosome_sources[chrom].get('csiSha256'):
                raise ValueError('Absent target lacks dependent interval or pinned empty-CSI proof')
            hashword(empty['csiSha256'])
        outcomes[index]=row; statuses[status]+=1
    if len(outcomes)!=23770 or dict(statuses)!=report.get('statusCounts') or any(type(v) is not int for v in report['statusCounts'].values()):
        raise ValueError('Incomplete outcome census/summary')
    selected={i for i,row in outcomes.items() if row['status']=='selected'}
    if not selected or integer(report.get('decodedPresentTargetCount'))!=len(selected): raise ValueError('Missing selected census')
    shard_rows=set(); used_receipts=set(); used_intervals=set()
    report_bytes=len(json.dumps(report,separators=(',',':'),allow_nan=False).encode())
    report_path=root/'semantic-report.json'
    if report_path.exists():
        if report_path.is_symlink() or report_path.resolve().parent!=root.resolve() or report_path.stat().st_size>2000000: raise ValueError('Report file bound/escape')
        report_raw=report_path.read_bytes()
        if json.loads(report_raw)!=report: raise ValueError('Physical report mismatch')
        report_bytes=len(report_raw)
    physical_bytes=report_bytes+sum(v['bytes'] for v in report['artifacts'].values())
    shard_count=0
    for shard_index,shard in enumerate(stream(root,'shards',report['artifacts']['shards'])):
        shard_count+=1
        rows=shard.get('targetRows'); record_hashes=shard.get('recordSha256'); links=shard.get('recordSelectionIntervalIds')
        if type(rows) is not list or not 1<=len(rows)<=16 or len(set(rows))!=len(rows) or integer(shard.get('records'))!=len(rows) or shard.get('samples')!=samples:
            raise ValueError('Malformed native shard census')
        path=root/f'shard-{shard_index:05d}.bcf'
        if shard.get('path')!=str(path.resolve()) or path.resolve().parent!=root.resolve() or path.is_symlink(): raise ValueError('Shard path escape')
        size=path.stat().st_size
        if size>20*1024**2: raise ValueError('Shard physical bound')
        physical_bytes+=size
        if physical_bytes>1024**3: raise ValueError('Combined physical artifact bound')
        digest=hashlib.sha256()
        with path.open('rb') as source:
            for block in iter(lambda:source.read(1048576),b''): digest.update(block)
        if digest.hexdigest()!=shard.get('bgzfSha256'): raise ValueError('Shard physical hash mismatch')
        with gzip.open(path,'rb') as source: raw=source.read(16*1024**2+1)
        if len(raw)>16*1024**2 or hashlib.sha256(raw).hexdigest()!=shard.get('rawSha256') or raw[:5]!=b'BCF\x02\x02': raise ValueError('Shard raw bound/hash/header')
        header_end=9+struct.unpack_from('<I',raw,5)[0]
        header=raw[:header_end]
        if header_end>1000000 or header[-1:]!=b'\0' or hashlib.sha256(header).hexdigest()!=shard.get('originalHeaderSha256'): raise ValueError('Shard original header mismatch')
        sample_lines=[line for line in header[9:-1].decode('utf8').splitlines() if line.startswith('#CHROM\t')]
        if len(sample_lines)!=1 or sample_lines[0].split('\t')[9:]!=samples: raise ValueError('Shard actual public sample order mismatch')
        offset=header_end; hashes=[]
        while offset<len(raw):
            if offset+8>len(raw): raise ValueError('Truncated opaque record')
            shared,individual=struct.unpack_from('<II',raw,offset); end=offset+8+shared+individual
            if shared<24 or end>len(raw) or end-offset>2000000: raise ValueError('Opaque record bound')
            hashes.append(hashlib.sha256(raw[offset:end]).hexdigest()); offset=end
        if hashes!=shard.get('recordSha256'): raise ValueError('Shard opaque record hash census mismatch')
        if type(record_hashes) is not list or type(links) is not list or len(record_hashes)!=len(rows) or len(links)!=len(rows): raise ValueError('Missing per-record shard proof')
        used=set()
        for position,index in enumerate(rows):
            integer(index,0,23769)
            if index not in selected or index in shard_rows or shard['markers'][position]!=markers[index] or record_hashes[position]!=outcomes[index]['recordSha256']:
                raise ValueError('Duplicate/foreign shard-record join')
            shard_rows.add(index)
            if type(links[position]) is not list or not links[position] or len(set(links[position]))!=len(links[position]): raise ValueError('Missing record intervals')
            for identifier in links[position]:
                integer(identifier)
                if identifier not in intervals or index not in intervals[identifier]['affectedTargetRows']: raise ValueError('Foreign record interval join')
                used_intervals.add(identifier)
                used.update(intervals[identifier]['usedReceiptKeys'])
        if shard.get('usedReceiptKeys')!=sorted(used): raise ValueError('Shard source receipt union mismatch')
        used_receipts.update(used)
    if shard_rows!=selected: raise ValueError('Incomplete shard coverage')
    if shard_count>(len(selected)+15)//16+22: raise ValueError('Shard count resource ceiling')
    allowed={name+'.jsonl' for name in ARTIFACTS}|{'semantic-report.json'}|{f'shard-{i:05d}.bcf' for i in range(shard_count)}
    if any(path.name not in allowed or not path.is_file() for path in root.iterdir()): raise ValueError('Additional/unreferenced physical artifact')
    if physical_bytes>1024**3: raise ValueError('Combined report/artifact budget')
    # Absence-only intervals legitimately have no shard; all intervals must be
    # joined to outcomes, and every catalog receipt must be used by an interval.
    all_interval_receipts={key for interval in intervals.values() for key in interval['usedReceiptKeys']}
    if all_interval_receipts!=set(receipts) or any(not row['affectedTargetRows'] for row in intervals.values()): raise ValueError('Unreferenced receipt/interval')
    comparisons=set(); gt=collections.Counter(); fields={tag:collections.Counter() for tag in ('GP','PL','AD')}
    for row in stream(root,'comparisons',report['artifacts']['comparisons']):
        index=integer(row.get('row'),0,23769)
        if index not in selected or index in comparisons or row.get('marker')!=markers[index]: raise ValueError('Duplicate/foreign comparison')
        comparisons.add(index)
        counts=row.get('GTcomparison')
        gtkeys={'exactCount','documentedFirstPhaseNormalizationCount','mismatchCount','dosageMismatchCount'}
        if type(counts) is not dict or set(counts)!=gtkeys: raise ValueError('Missing GT counts')
        for value in counts.values(): integer(value,0,278)
        if counts['exactCount']+counts['documentedFirstPhaseNormalizationCount']!=278 or counts['mismatchCount'] or counts['dosageMismatchCount']: raise ValueError('GT mismatch/incomplete accounting')
        gt.update(counts)
        for key in ('originalGTSemanticWordsSha256','nativeGTWordsSha256'): hashword(row.get(key))
        for tag,width in (('GP',3),('PL',3),('AD',2)):
            digest=row.get('nativeFieldRawSha256',{}).get(tag)
            if digest is None:
                # Current producer does not publish this additive receipt. Fail
                # closed until a reviewed successor proves genuine field absence.
                evidence=row.get('nativeFieldAbsenceReceipt',{}).get(tag)
                if evidence!={'status':'record-absent','fieldAbsentCells':278*width} or type(evidence.get('fieldAbsentCells')) is not int:
                    raise ValueError('Null native digest lacks explicit field-absence evidence')
            else: hashword(digest)
        for tag,width in (('GP',3),('PL',3),('AD',2)):
            count=row['fields'][tag]['counts']; allowed={'comparedCells','mask','float32-bits' if tag=='GP' else 'integer-value'}
            if type(count) is not dict or 'comparedCells' not in count or set(count)-allowed: raise ValueError('Missing FORMAT counts')
            for value in count.values(): integer(value,0,278*width)
            if count['comparedCells']!=278*width or any(value for key,value in count.items() if key!='comparedCells'): raise ValueError('FORMAT mismatch/incomplete accounting')
            fields[tag].update(count)
    summary_gt=report.get('GTcomparison')
    summary_fields=report.get('fieldMismatchCounts')
    if type(summary_gt) is not dict or any(type(value) is not int for value in summary_gt.values()) or type(summary_fields) is not dict:
        raise ValueError('Literal aggregate counts required')
    for tag in ('GP','PL','AD'):
        if type(summary_fields.get(tag)) is not dict or any(type(value) is not int for value in summary_fields[tag].values()):
            raise ValueError('Literal FORMAT aggregate counts required')
    if comparisons!=selected or dict(gt)!=report.get('GTcomparison') or {tag:dict(count) for tag,count in fields.items()}!=report.get('fieldMismatchCounts'):
        raise ValueError('Comparison summary/census mismatch')
    return {'artifactVerificationPassed':True,'targets':23770,'samples':278,'selected':len(selected),
            'independentAbsenceCensus':False,'fitApproved':False,'q1Unblocked':False}
