"""LOCAL ONLY source proposal: identifier concordance, never donor merging."""
import csv
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).parent
spec = importlib.util.spec_from_file_location('local_inspector', HERE/'inspect-local-chr22-header-index.py')
I = importlib.util.module_from_spec(spec)
spec.loader.exec_module(I)
ROOT = Path('D:/BioLens-Verification-Archive')
OUTPUT = ROOT/'gnomad-source-id-reconciliation-v1'
LIMIT = 16*1024*1024
NATIVE = {'Pima','Maya','Mayan','Colombian','Surui','Karitiana','pima','maya','mayan','colombian','surui','karitiana'}
PERMISSION = 'SGDP-lite category: X=FullyPublic, Y=SignedLetterNoDelay, Z=SignedLetterDelay, DO_NOT_USE=do.not.use'
FILES = {
 'header': (ROOT/'gnomad-chr22-header-index-inspection-v1/inspection.json', 'a3acd6322404a97784dc5f2c4e457ac719e94e9b9e0d40ead035075025dfed26'),
 'candidates': (ROOT/'gnomad-sample-metadata-nested-v1/interpretation.json', '7b4100134da7e846bfd342f81e0567574acfa20293fb860c70dbc9cb402e5204'),
 'metadata': (ROOT/'gnomad-sample-metadata-v1/source.sample_meta.tsv.bgz', 'd5c212dd6534fbaf6deb1110cc70a6e9fd0322b97f27d6f0acde2a3fa6cb52a9'),
 'panel': (ROOT/'ancestry-reference-1d340cd3/samples.panel', 'b4023dc6ee2d62ee89c8d4d347db4d348e65518d66d346574cdae7a4bbd76858'),
 'anchor': (ROOT/'ancestry-mixture-q1-root-acceptance-v1.json', '2f45772e77b11f4690a3afa58194f16cf0c63892ec55adc08258a0c887926ba0'),
 'sgdp': (HERE/'sgdp-public-probe-v2/metadata.txt', '1e4f0076ddadc57ce9feb252c1f9a782ea9d5ba4e6606627fcd60e9c5bf2ef33'),
 'probe': (HERE/'sgdp-public-probe-v2/probe.json', 'cb5d03b2af4c897b5ebb94dd07fa50fa8d8e8575567aa72f0a47469c4375e893'),
}


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def bounded_json(raw):
    def unique_pairs(pairs):
        result = {}
        for key,value in pairs:
            if key in result:
                raise ValueError('Duplicate JSON key.')
            result[key] = value
        return result
    value = json.loads(raw,object_pairs_hook=unique_pairs)
    nodes = 0
    def visit(item, depth):
        nonlocal nodes
        nodes += 1
        if depth > 64 or nodes > 250000:
            raise ValueError('JSON depth/node cap.')
        if isinstance(item, dict):
            for child in item.values():
                visit(child, depth+1)
        elif isinstance(item, list):
            for child in item:
                visit(child, depth+1)
    visit(value, 0)
    return value


def reserve_read(reserved,size):
    if type(size) is not int or size<0 or reserved+size+1>LIMIT:
        raise ValueError('Combined requested-read cap before open.')
    return reserved+size+1


def inflate_metadata(raw):
    inflated,_ = I.bgzf(raw,limit=16*1024*1024)
    if len(inflated)!=11716888 or digest(inflated)!='8b80395598420c2b7847557363d34d8d5e6146cf2df40c8c001a5659925f1479':
        raise ValueError('Inflated metadata identity changed.')
    return inflated


def encode_result(result):
    encoded = I.P.R.json_bytes(result)
    if len(encoded)>4*1024*1024:
        raise ValueError('Output4MiB cap; no rows silently dropped.')
    return encoded


def read_inputs(files=FILES):
    raw_files,reserved = {},0
    for key,(path,expected_sha) in files.items():
        for ancestor in path.parents:
            I.P.R.safe_directory(ancestor)
        size = path.lstat().st_size
        reserved = reserve_read(reserved,size)
        raw = I.P.read_pinned(path,size)
        if len(raw)!=size or digest(raw)!=expected_sha:
            raise ValueError('Pinned source changed: '+key)
        raw_files[key]=raw
    return raw_files


def parse_metadata(text):
    lines = text.splitlines()
    columns = lines[0].split('\t')
    required = {'s','hgdp_tgp_meta','relatedness_inference','high_quality'}
    if len(set(columns)) != len(columns) or not required.issubset(columns) or any(x.upper() in {'GT','AD','PL','GQ','DP','LOCUS','ALLELES','CHROM','POS'} for x in columns):
        raise ValueError('Nested sample-metadata schema required.')
    rows = []
    for number, line in enumerate(lines[1:], 2):
        cells = line.split('\t')
        if len(cells) != len(columns):
            raise ValueError('Metadata row width.')
        source = dict(zip(columns, cells))
        meta = None if source['hgdp_tgp_meta']=='NA' else bounded_json(source['hgdp_tgp_meta'])
        related = None if source['relatedness_inference']=='NA' else bounded_json(source['relatedness_inference'])
        if any(x is not None and not isinstance(x, dict) for x in (meta, related)):
            raise ValueError('Nested objects required.')
        meta, related = meta or {}, related or {}
        quality = {'true': True, 'false': False, 'NA': None}
        if source['high_quality'] not in quality:
            raise ValueError('Explicit high_quality literal required.')
        row = {'sourceSampleId': source['s'], 'project': meta.get('project'), 'population': meta.get('population'),
               'geneticRegion': meta.get('genetic_region'), 'highQuality': quality[source['high_quality']],
               'related': related.get('related'), 'relatedSamples': related.get('related_samples'),
               'technicalMetadata': meta.get('hgdp_technical_meta')}
        for key in ('sourceSampleId','project','population','geneticRegion'):
            if row[key] is not None and not isinstance(row[key], str):
                raise ValueError('Metadata string/null schema.')
        if not row['sourceSampleId'] or row['sourceSampleId']=='NA' or (row['related'] is not None and type(row['related']) is not bool):
            raise ValueError('Invalid source identity/related flag.')
        if row['relatedSamples'] is not None and not isinstance(row['relatedSamples'], list):
            raise ValueError('related_samples array/null required.')
        if row['technicalMetadata'] is not None and not isinstance(row['technicalMetadata'], dict):
            raise ValueError('technical metadata object/null required.')
        row['metadataLine'] = number
        rows.append(row)
        if len(rows)>10000:
            raise ValueError('Metadata row cap.')
    return rows


def unique_ids(values, label):
    if len(values)>10000 or any(not isinstance(v,str) or not v for v in values) or len(set(values))!=len(values):
        raise ValueError('Duplicate/invalid/capped '+label)


def reconcile(header_ids, rows, historical_candidates, panel_rows, anchored_sgdp_ids, sgdp_rows,
              expected=(4151,62,2504,278)):
    unique_ids(header_ids, 'header IDs')
    unique_ids([r['sourceSampleId'] for r in rows], 'metadata IDs')
    unique_ids([r[0] for r in panel_rows], 'base panel IDs')
    unique_ids(anchored_sgdp_ids, 'anchored SGDP IDs')
    if (len(header_ids), len(historical_candidates),len(panel_rows),len(anchored_sgdp_ids)) != expected:
        raise ValueError('Frozen inventory counts changed.')
    lookup = {r['sourceSampleId']:r for r in rows}
    header_set, panel_set = set(header_ids), {r[0] for r in panel_rows}
    actual_candidates = [r for r in rows if r['project']=='HGDP' and r['population'] in NATIVE]
    old = {r['sourceSampleId']:r for r in historical_candidates}
    unique_ids([r['sourceSampleId'] for r in historical_candidates], 'historical candidate IDs')
    if set(old) != {r['sourceSampleId'] for r in actual_candidates}:
        raise ValueError('Historical all-candidate census differs.')
    keys = ('sourceSampleId','project','population','geneticRegion','highQuality','related','relatedSamples','technicalMetadata')
    if any(any(r[k] != old[r['sourceSampleId']].get(k) for k in keys) for r in actual_candidates):
        raise ValueError('Historical candidate contents differ.')
    # Do not delete missing/extra rows: retain full inventory and explicit mismatch.
    ordered = []
    for column, identifier in enumerate(header_ids):
        row = lookup.get(identifier)
        ordered.append({'vcfColumn':column+9, 'sourceSampleId':identifier, 'metadata':row,
                        'basePanelExactId':identifier in panel_set,
                        'candidate':identifier in old, 'status':'exact-source-id' if row else 'missing-metadata'})
    sgdp_lookup = {}
    for number, row in enumerate(sgdp_rows,2):
        for field in ('SGDP_ID','Population_ID','Region','Embargo',PERMISSION):
            if not isinstance(row.get(field),str):
                raise ValueError('Original SGDP permission schema missing.')
            row[field].encode('ascii')
        identity = row.get('SGDP_ID')
        if not identity or identity in sgdp_lookup:
            raise ValueError('Duplicate/missing SGDP_ID.')
        sgdp_lookup[identity] = (number,row)
    edges, alias_candidates, token_records = [], [], {}
    for anchor_id in anchored_sgdp_ids:
        matches = [(identity, record) for identity,record in sgdp_lookup.items() if identity+'.DG'==anchor_id]
        if len(matches)!=1:
            raise ValueError('Anchored SGDP representation bridge not unique.')
        identity,(number,row) = matches[0]
        anchor_id.encode('ascii')
        if row.get('Embargo')!='FullyPublic' or row[PERMISSION]!='X':
            raise ValueError('Anchored SGDP row not explicitly public.')
        edges.append({'anchorId':anchor_id,'metadataId':identity,'sgdpLine':number,'kind':'explicit-anchor-representation-only'})
        for field in ('Illumina_ID','Sample_ID','Sample_ID(Aliases)'):
            token = row.get(field)
            if not token:
                continue
            token_records.setdefault(token,[]).append({'anchorId':anchor_id,'line':number,'field':field})
            # Alias cells are kept opaque, including any unknown delimiter.
            if token in header_set:
                alias_candidates.append({'vcfSourceId':token,'anchorId':anchor_id,'sgdpLine':number,
                                         'field':field,'literalCell':token,'status':'explicit-field-candidate-not-merged'})
    if len(edges)+len(alias_candidates)>100000:
        raise ValueError('Identifier evidence edge cap.')
    collisions = [{'token':token,'records':records,'status':'ambiguous-not-merged'} for token,records in sorted(token_records.items())
                  if len({r['anchorId'] for r in records})>1]
    return {'inventory':ordered, 'metadataOnlyRows':[r for r in rows if r['sourceSampleId'] not in header_set],
            'headerOnlyIds':sorted(header_set-set(lookup)), 'allCandidateIds':sorted(old),
            'candidateMissingHeader':sorted(set(old)-header_set),
            'basePanelRows':[{'sourceSampleId':r[0],'originalFields':r,'headerExactId':r[0] in header_set} for r in panel_rows],
            'sgdpRepresentationEdges':edges,'literalAliasCandidates':alias_candidates,'aliasCollisions':collisions,
            'opaqueSgdpMetadataRows':sgdp_rows,
            'headerMetadataConcordant':header_set==set(lookup), 'canonicalDonorsChosen':False,
            'technicalCategoriesUsedAsEdges':False,'relatednessClosureProved':False,'sealApproved':False,'fitApproved':False}


def perform_reconciliation():
    if os.name!='nt':
        raise ValueError('Windows fixed output only.')
    for directory in (Path('D:/'), ROOT):
        I.P.R.safe_directory(directory)
    raw_files = read_inputs()
    probe = bounded_json(raw_files['probe'])
    if probe['sources']['metadata.txt']['sha256']!=FILES['sgdp'][1]:
        raise ValueError('Original SGDP probe source authority differs.')
    inflated = inflate_metadata(raw_files['metadata'])
    rows = parse_metadata(inflated.decode('utf-8',errors='strict'))
    header = bounded_json(raw_files['header'])['vcfHeader']
    if header.get('complete') is not True:
        raise ValueError('Complete VCF #CHROM required.')
    panel = [line.split() for line in raw_files['panel'].decode('ascii').splitlines()[1:] if line.strip()]
    sgdp_rows = list(csv.DictReader(io.StringIO(raw_files['sgdp'].decode('latin1')),delimiter='\t'))
    if len(sgdp_rows)!=344:
        raise ValueError('Original SGDP row census changed.')
    result = reconcile(header['sourceSampleIds'], rows, bounded_json(raw_files['candidates'])['candidateRows'], panel,
                       bounded_json(raw_files['anchor'])['publicSampleOrder'], sgdp_rows)
    result['inputPins']={key:{'sha256':expected,'bytes':len(raw_files[key])} for key,(_,expected) in FILES.items()}
    encoded = encode_result(result)
    I.P.R.write_new(OUTPUT/'reconciliation.json',encoded)
    I.P.R.write_new(OUTPUT/'completed.json',I.P.R.json_bytes({'status':'complete','scientificAcceptance':False}))


def worker():
    if os.name!='nt':
        raise ValueError('Windows fixed output only.')
    for directory in (Path('D:/'), ROOT):
        I.P.R.safe_directory(directory)
    OUTPUT.mkdir(exist_ok=False)
    I.P.R.safe_directory(OUTPUT)
    I.P.R.write_new(OUTPUT/'failure-or-incomplete.json',I.P.R.json_bytes({'status':'incomplete'}))
    try:
        perform_reconciliation()
    except Exception as error:
        I.P.R.write_new(OUTPUT/'failed.json',I.P.R.json_bytes({'status':'failed','error':str(error)}))
        raise


def supervise():
    child = subprocess.Popen([sys.executable,'-I','-S','-B',str(Path(__file__).resolve()),'--worker'],
        stdin=subprocess.DEVNULL,env={**os.environ,'BIOLENS_ID_RECONCILIATION_SUPERVISED':'1'},
        creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    try:
        return child.wait(timeout=30)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait()
        return 124


if __name__=='__main__':
    if sys.argv[1:]==['--worker'] and os.environ.get('BIOLENS_ID_RECONCILIATION_SUPERVISED')=='1':
        worker()
    elif sys.argv[1:]==['--reconcile-local-only']:
        raise SystemExit(supervise())
    else:
        raise SystemExit('Explicit supervised --reconcile-local-only required; source is not GO.')
