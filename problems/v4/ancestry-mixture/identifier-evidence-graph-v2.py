"""Identifier evidence components; no inferred donor unions or scientific seal."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import stat
import types
import builtins
import zlib

HERE=Path(__file__).parent
HELPER=HERE/'reconcile-retained-source-identifiers.py'
HELPER_SHA256='d0f53e1d33867c1673db531880d9b17176bd0adae5731662249f753535e17a70'
RAW_LIMIT=16*1024*1024
CLOSURE_PINS={
 'reconcile-retained-source-identifiers.py':HELPER_SHA256,
 'inspect-local-chr22-header-index.py':'7c6ae6f9cfdd6d29043b7de10bcccd1a4c19509d4c0353b3ae16dfedd4362451',
 'probe-chr22-stored-range.py':'a55f7d4859945bd802302fe9e4eb500647bba4d2104526d2d6cc2a6b69e372d3',
 'resolve-public-object-metadata.py':'a049de8ed6484e029b5f175ffc53f28f1aaf5a8c050f11cca8b3f5c1f322ebd7',
}
OUTPUT=Path('D:/BioLens-Verification-Archive/gnomad-source-id-evidence-graph-v2')
EDGE_LIMIT=100000
OUTPUT_LIMIT=4*1024*1024
FAILURE_RESERVE=16384
# Separate fixed decoded JSON ceiling; compressed publications still share the
# original aggregate4MiB output budget. No records are omitted to fit either.
DECODED_LIMIT=8*1024*1024
TECHNICAL_FIELD_AUTHORITY={}  # No source/schema authorization for library/accession IDs yet.


def verify_helper_ancestors(path=HELPER):
    for ancestor in path.parents:
        info=ancestor.lstat()
        if not stat.S_ISDIR(info.st_mode) or getattr(info,'st_file_attributes',0)&1024:
            raise ValueError('Helper ancestor directory/reparse violation.')


class FrozenClosure:
    """Per-module importlib facade; no global loader patch or filesystem import."""
    def __init__(self,retained):
        self.retained=retained
        self.modules={}
        self.states={}
        self.util=types.SimpleNamespace(spec_from_file_location=self.spec,
                                       module_from_spec=self.module)
        self.importlib=types.SimpleNamespace(util=self.util)
    def spec(self,name,path):
        key=str(Path(path).absolute())
        if key not in self.retained:
            raise ValueError('Unknown local dependency outside frozen closure.')
        return types.SimpleNamespace(name=name,path=key,loader=self)
    def module(self,spec):
        if spec.path in self.modules:
            raise ValueError('Duplicate local module request.')
        module=types.ModuleType(spec.name)
        module.__file__=spec.path
        module.__spec__=spec
        self.modules[spec.path]=module
        return module
    def importing(self,name,globals=None,locals=None,fromlist=(),level=0):
        if name=='importlib.util' and level==0:
            return self.util if fromlist else self.importlib
        if name=='importlib' or name.startswith('importlib.'):
            raise ValueError('Unapproved dynamic import facility.')
        # Original helper bodies import only these reviewed stdlib roots.
        allowed={'csv','hashlib','io','json','os','pathlib','subprocess','sys',
                 'struct','zlib','re','stat','time','urllib','email'}
        if level or name.split('.')[0] not in allowed:
            raise ValueError('Unapproved helper import: '+name)
        return builtins.__import__(name,globals,locals,fromlist,level)
    def exec_module(self,module):
        key=module.__file__
        if key not in self.retained or self.modules.get(key) is not module:
            raise ValueError('Unissued frozen module.')
        if self.states.get(key) is not None:
            raise ValueError('Cyclic/duplicate frozen module execution.')
        self.states[key]='loading'
        module.__dict__['__builtins__']={**vars(builtins),'__import__':self.importing}
        exec(compile(self.retained[key],key,'exec'),module.__dict__)
        self.states[key]='complete'


def read_closure(pins=CLOSURE_PINS):
    retained={}
    reserved=0
    for filename,digest in pins.items():
        path=HERE/filename
        verify_helper_ancestors(path)
        info=path.lstat()
        size=info.st_size
        if size<0 or size>128*1024 or not stat.S_ISREG(info.st_mode) or getattr(info,'st_file_attributes',0)&1024:
            raise ValueError('Helper source cap/regular-file/reparse violation.')
        if reserved+size+1>RAW_LIMIT:
            raise ValueError('Combined requested raw budget before helper open.')
        reserved+=size+1
        with path.open('rb') as handle: raw=handle.read(size+1)
        if len(raw)!=size or hashlib.sha256(raw).hexdigest()!=digest:
            raise ValueError('Reviewed closure source pin missing/changed.')
        retained[str(path.absolute())]=raw
    return retained,reserved


def load_helper():
    retained,reserved=read_closure()
    closure=FrozenClosure(retained)
    module=closure.module(closure.spec('identifier_diagnostic',HELPER))
    closure.exec_module(module)
    return module,reserved


def graph(diagnostic,edge_limit=EDGE_LIMIT):
    """Pure graph over diagnostic records. Components are evidence, not donors.

    Declared bridges: VCF<->metadata exact source ID; base<->VCF exact panelID;
    individually authorized SGDP-anchor .DG edge; SGDP Illumina_ID/Sample_ID
    exact whole-cell equality with VCF sourceID is a candidate cross-field edge.
    Aliases whole cells remain their own namespace, no undeclared bridge.
    """
    nodes=[]
    edges=[]
    index={}
    tokens={}
    token_members={}
    literal_namespaces={}
    record_nodes=[]
    def node(key,kind,source,identifier,labels=None,flags=None):
        if key in index:
            raise ValueError('Duplicate record/token node key.')
        number=len(nodes)
        index[key]=number
        nodes.append([kind,source,identifier,labels or {},flags or []])
        if kind!='token': record_nodes.append(number)
        return number
    def edge(a,b,kind,pointer):
        if len(edges)>=edge_limit:
            raise ValueError('Evidence edge cap; no truncation.')
        edges.append([a,b,kind,pointer])
    def token(record,namespace,value,pointer):
        if not isinstance(value,str) or not value:
            return
        key=(namespace,value)
        if key not in tokens:
            tokens[key]=node(('token',)+key,'token',namespace,value)
            token_members[key]=[]
        edge(record,tokens[key],'literal-token-membership',pointer)
        token_members[key].append(record)
        literal_namespaces.setdefault(value,set()).add(namespace)
    metadata_nodes={}
    vcf_nodes={}
    base_nodes={}
    sgdp_nodes={}
    for i,item in enumerate(diagnostic['inventory']):
        identifier=item['sourceSampleId']
        vcf_nodes[identifier]=node(('vcf',i),'vcf',['inventory',i],identifier,
                                  {'namespace':'gnomad-v3.1.2','population':None},['candidate'] if item['candidate'] else [])
        token(vcf_nodes[identifier],'vcf-source-id',identifier,['inventory',i,'sourceSampleId'])
        row=item.get('metadata')
        if row is not None:
            metadata_nodes[identifier]=node(('metadata',row['metadataLine']),'metadata',
                ['inventory',i,'metadata'],identifier,{'namespace':'gnomad-v3.1.2','population':row['population'],
                'project':row['project']},['candidate'] if item['candidate'] else [])
            token(metadata_nodes[identifier],'metadata-source-id',identifier,
                  ['inventory',i,'metadata','sourceSampleId'])
            edge(vcf_nodes[identifier],metadata_nodes[identifier],'exact-record-concordance',['inventory',i])
    for i,row in enumerate(diagnostic['metadataOnlyRows']):
        identifier=row['sourceSampleId']
        metadata_nodes[identifier]=node(('metadata',row['metadataLine']),'metadata',['metadataOnlyRows',i],identifier,
            {'namespace':'gnomad-v3.1.2','population':row['population'],'project':row['project']},
            ['candidate'] if identifier in diagnostic['allCandidateIds'] else [])
        token(metadata_nodes[identifier],'metadata-source-id',identifier,
              ['metadataOnlyRows',i,'sourceSampleId'])
    for i,row in enumerate(diagnostic['basePanelRows']):
        identifier=row['sourceSampleId']
        fields=row['originalFields']
        base_nodes[identifier]=node(('base',i),'base',['basePanelRows',i],identifier,
                                  {'namespace':'original-2504-panel','population':fields[1] if len(fields)>1 else None})
        token(base_nodes[identifier],'base-source-id',identifier,['basePanelRows',i,'sourceSampleId'])
        if identifier in vcf_nodes:
            edge(base_nodes[identifier],vcf_nodes[identifier],'exact-panel-vcf-token-candidate',['basePanelRows',i])
    for i,row in enumerate(diagnostic['opaqueSgdpMetadataRows']):
        identifier=row['SGDP_ID']
        permission='SGDP-lite category: X=FullyPublic, Y=SignedLetterNoDelay, Z=SignedLetterDelay, DO_NOT_USE=do.not.use'
        public=row.get('Embargo')=='FullyPublic' and row.get(permission)=='X'
        current=node(('sgdp',i),'sgdp',['opaqueSgdpMetadataRows',i],identifier,
                     {'namespace':'sgdp-original','population':row.get('Population_ID'),'region':row.get('Region')},
                     ['public-source-label' if public else 'restricted-or-unresolved-permission'])
        sgdp_nodes[identifier]=current
        for field in ('SGDP_ID','Illumina_ID','Sample_ID','Sample_ID(Aliases)'):
            value=row.get(field)
            token(current,'sgdp:'+field,value,['opaqueSgdpMetadataRows',i,field])
            # These two candidate bridges are declared above, not inferred by regex.
            if field in ('Illumina_ID','Sample_ID') and value in vcf_nodes:
                edge(current,vcf_nodes[value],'explicit-cross-field-candidate',
                     ['opaqueSgdpMetadataRows',i,field])
    for i,row in enumerate(diagnostic['sgdpRepresentationEdges']):
        current=node(('anchor',i),'anchor',['sgdpRepresentationEdges',i],row['anchorId'],
                     {'namespace':'anchored-public-sgdp'})
        token(current,'anchor-source-id',row['anchorId'],
              ['sgdpRepresentationEdges',i,'anchorId'])
        edge(current,sgdp_nodes[row['metadataId']],'individually-public-anchored-representation',
             ['sgdpRepresentationEdges',i])
    # No technical ID mappings are authorized. Explicit unavailable state is
    # retained; categorical source/PCR/library_type never enter token edges.
    if TECHNICAL_FIELD_AUTHORITY:
        raise ValueError('Technical mapping needs a separately reviewed implementation/version.')
    adjacency=[[] for _ in nodes]
    for i,(a,b,_,_) in enumerate(edges):
        adjacency[a].append((b,i)); adjacency[b].append((a,i))
    components=[]
    owner={}
    for start in range(len(nodes)):
        if start in owner: continue
        pending=[start]; members=[]; edge_ids=set()
        component=len(components); owner[start]=component
        while pending:
            current=pending.pop(); members.append(current)
            for other,eid in adjacency[current]:
                edge_ids.add(eid)
                if other not in owner:
                    owner[other]=component; pending.append(other)
        members.sort()
        statuses={'unresolved-identity','technical-evidence-unavailable'}
        evidence_kinds={edges[eid][2] for eid in edge_ids}
        if 'exact-record-concordance' in evidence_kinds: statuses.add('exact-record-overlap')
        if 'explicit-cross-field-candidate' in evidence_kinds: statuses.add('explicit-alias-candidate')
        label_assertions={}
        literal_collisions=[]
        for nid in members:
            kind,source,identifier,labels,_=nodes[nid]
            population=labels.get('population')
            if population is not None:
                label_assertions.setdefault(labels['namespace'],{}).setdefault(population,[]).append(nid)
            if kind=='token':
                namespace=source
                records=token_members[(namespace,identifier)]
                if len(set(records))>1: statuses.add('ambiguous-token-multiplicity')
                if len(literal_namespaces[identifier])>1:
                    statuses.add('cross-namespace-collision')
                    literal_collisions.append([nid,sorted(literal_namespaces[identifier])])
        if any(len(assertions)>1 for assertions in label_assertions.values()): statuses.add('conflicting-labels')
        if len(label_assertions)>1: statuses.add('cross-namespace-labels-unadjudicated')
        components.append({'nodes':members,'edges':sorted(edge_ids),'statuses':sorted(statuses),
                           'populationAssertions':label_assertions,'crossNamespaceTokenCollisions':literal_collisions})
    if len(owner)!=len(nodes) or sum(len(c['edges']) for c in components)!=len(edges):
        raise ValueError('Graph partition lost nodes/edges.')
    return {'schema':'biolens-identifier-evidence-graph/2','nodes':nodes,'edges':edges,'components':components,
            'recordNodes':len(record_nodes),'sourceInventories':diagnostic,'technicalFieldAuthority':{},
            'canonicalDonorsChosen':False,'relatednessClosureProved':False,'sealApproved':False,'fitApproved':False}


def with_related_sample_evidence(result,metadata_raw):
    """Opt-in label-blind evidence connectivity, NOT donor/kinship adjudication.

    The original identity graph is unchanged. Every reported pair is retained,
    regardless of source related/drop flags or numeric sign. Raw source bytes
    are content-bound only; callers still must establish parsed-row derivation
    and remote provenance independently before any scientific use.
    """
    import math,re
    if type(metadata_raw)is not bytes or not 0<len(metadata_raw)<=RAW_LIMIT:
        raise ValueError('Bounded exact raw metadata bytes required.')
    diagnostic=result['sourceInventories']
    pin=diagnostic.get('inputPins',{}).get('metadata')
    expected=pin.get('sha256')if type(pin)is dict else pin
    if type(expected)is not str or not re.fullmatch('[0-9a-f]{64}',expected)or hashlib.sha256(metadata_raw).hexdigest()!=expected:
        raise ValueError('Exact original metadata raw digest required.')
    if type(pin)is dict and (set(pin)!={'bytes','sha256'}or type(pin['bytes'])is not int or pin['bytes']!=len(metadata_raw)):
        raise ValueError('Original metadata raw byte count mismatch.')
    nodes=result['nodes'];edges=result['edges']
    if len(nodes)>EDGE_LIMIT or len(edges)>EDGE_LIMIT:raise ValueError('Original graph exceeds evidence bounds.')
    metadata={};vcf={}
    for index,node in enumerate(nodes):
        if node[0]in ('metadata','vcf'):
            lookup=metadata if node[0]=='metadata'else vcf
            if node[2]in lookup:raise ValueError('Duplicate literal source record ID.')
            lookup[node[2]]=index
    rows=[]
    for index,item in enumerate(diagnostic['inventory']):
        if item.get('metadata')is not None:rows.append((item['metadata'],['inventory',index,'metadata']))
    rows.extend((row,['metadataOnlyRows',index])for index,row in enumerate(diagnostic['metadataOnlyRows']))
    if len(rows)>10000:raise ValueError('Full metadata row bound exceeded; no truncation.')
    external=[];external_ids={};observations=[];row_status=[];seen=set()
    def endpoint(identifier):
        if identifier in metadata:return metadata[identifier]
        if identifier in vcf:return vcf[identifier]
        if identifier not in external_ids:
            if len(nodes)+len(external)>=EDGE_LIMIT:raise ValueError('Referenced endpoint node cap; no omission.')
            external_ids[identifier]=len(nodes)+len(external)
            external.append({'sourceSampleId':identifier,'namespace':'gnomad-v3.1.2',
                             'status':'referenced-without-source-record-not-an-independent-donor'})
        return external_ids[identifier]
    for row,pointer in rows:
        identifier=row['sourceSampleId'];flag=row.get('related');pairs=row.get('relatedSamples')
        if identifier in seen or identifier not in metadata:raise ValueError('Full unique metadata source records required.')
        seen.add(identifier)
        if flag is not None and type(flag)is not bool:raise ValueError('Source related flag must be boolean/null.')
        if pairs is not None and type(pairs)is not list:raise ValueError('Source related_samples must be array/null.')
        row_status.append({'sourceSampleId':identifier,'pointer':pointer,'metadataLine':row['metadataLine'],
                           'sourceRelatedFlag':flag,'status':'not-recorded'if pairs is None else 'reported-empty-not-independence'if not pairs else 'reported-pairs',
                           'reportedPairs':None if pairs is None else len(pairs)})
        for offset,pair in enumerate(pairs or []):
            if type(pair)is not dict or set(pair)!={'s','kin','ibd0','ibd1','ibd2'}or type(pair['s'])is not str or not 0<len(pair['s'])<=256:
                raise ValueError('Exact observed related_samples partner s and kin/ibd fields required.')
            if any(type(pair[key])not in (int,float)or not math.isfinite(pair[key])for key in ('kin','ibd0','ibd1','ibd2')):
                raise ValueError('Finite raw kin/IBD observations required; negative values remain unchanged.')
            if len(edges)+len(observations)>=EDGE_LIMIT:raise ValueError('Relationship edge cap; no truncation.')
            observations.append({'from':metadata[identifier],'to':endpoint(pair['s']),
                'kind':'source-reported-relationship-not-identity','pointer':pointer+['relatedSamples',offset],
                'metadataLine':row['metadataLine'],'sourceRelatedFlag':flag,'raw':dict(pair)})
    if seen!=set(metadata):raise ValueError('All metadata nodes, including excluded/background records, must be covered.')
    parent=list(range(len(nodes)+len(external)))
    def find(node):
        if type(node)is not int or not 0<=node<len(parent):raise ValueError('Literal evidence endpoint out of bounds.')
        while parent[node]!=node:parent[node]=parent[parent[node]];node=parent[node]
        return node
    def union(a,b):
        a,b=find(a),find(b)
        if a!=b:parent[max(a,b)]=min(a,b)
    for a,b,_,_ in edges:union(a,b)
    for observation in observations:union(observation['from'],observation['to'])
    components={}
    for node in range(len(parent)):components.setdefault(find(node),[]).append(node)
    evidence={'schema':'biolens-source-reported-relationship-evidence/1',
        'source':{'sha256':expected,'bytes':len(metadata_raw),'sourceOriginVerified':False,
                  'parsedRowDerivationIndependentlyVerified':False,
                  'meaning':'Raw digest verifies content binding only; remote origin and parsed-row derivation require separate retained authority.'},
        'endpointField':'s','numericThresholdApplied':False,'rows':row_status,'observations':observations,
        'externalNodes':external,'externalNodeIndexStart':len(nodes),
        'conservativeEvidenceComponents':list(components.values()),
        'existingIdentifierEdgesIncluded':True,'existingIdentifierEdgesAreUnadjudicated':True,
        'canonicalDonorsChosen':False,'relatednessClosureProved':False,'eligibilityGranted':False,'sealApproved':False,'fitApproved':False}
    return {**result,'relationshipEvidence':evidence}


def with_verified_related_sample_evidence(result,metadata_raw):
    """Replay the EXISTING pinned full-metadata parser before row attestation.

    No input acquisition or worker invocation: raw bytes are supplied explicitly.
    This proves local derivation only, not remote origin or scientific fitness.
    """
    from itertools import zip_longest
    helper,_=load_helper()  # Verify the exact source closure before interpretation.
    if type(metadata_raw)is not bytes or not 0<len(metadata_raw)<=RAW_LIMIT:
        raise ValueError('Bounded exact compressed metadata bytes required.')
    if hashlib.sha256(metadata_raw).hexdigest()!=helper.FILES['metadata'][1]:
        raise ValueError('Existing pinned full metadata source required for derivation.')
    inflated=helper.inflate_metadata(metadata_raw)
    derived=helper.parse_metadata(inflated.decode('utf-8',errors='strict'))
    if result.get('schema')!='biolens-identifier-evidence-graph/2':
        raise ValueError('Existing identifier graph schema required.')
    diagnostic=result['sourceInventories'];recorded=[]
    derived_ids={row['sourceSampleId']for row in derived}
    inventory_ids=[item['sourceSampleId']for item in diagnostic['inventory']]
    if len(derived_ids)!=len(derived)or any(type(identifier)is not str or not identifier for identifier in inventory_ids)or len(set(inventory_ids))!=len(inventory_ids):
        raise ValueError('Full unique literal source identities required.')
    inventory_id_set=set(inventory_ids)
    for item in diagnostic['inventory']:
        row=item.get('metadata')
        if (row is not None)!=(item['sourceSampleId']in derived_ids):
            raise ValueError('Inventory metadata presence differs from full raw source.')
        if row is not None:
            if row.get('sourceSampleId')!=item.get('sourceSampleId'):
                raise ValueError('Inventory/source metadata identity mismatch.')
            recorded.append(row)
    recorded.extend(diagnostic['metadataOnlyRows'])
    if len(recorded)!=len(derived)or len(recorded)>10000:
        raise ValueError('Full parsed metadata row census differs; no omissions.')
    lines=[row.get('metadataLine')for row in recorded]
    if any(type(line)is not int or line<2 for line in lines)or len(set(lines))!=len(lines):
        raise ValueError('Unique literal original metadata line numbers required.')
    # Reconciliation orders inventory by VCF header, not by metadata source.
    # Reconstruct ONLY original line order; never sort/normalize partner arrays.
    recorded=sorted(recorded,key=lambda row:row['metadataLine'])
    def exact_row_tokens(rows):
        # Canonical JSON distinguishes bool/int, int/float, +/-zero, array order,
        # missing/extra keys and all nested values. No locale/label normalization.
        size=0
        for token in json.JSONEncoder(sort_keys=True,separators=(',',':'),ensure_ascii=True,allow_nan=False).iterencode(rows):
            if len(token)>RAW_LIMIT:raise ValueError('Parsed metadata comparison byte cap.')
            raw=token.encode('ascii');size+=len(raw)
            if size>RAW_LIMIT:raise ValueError('Parsed metadata comparison byte cap.')
            yield raw
    expected_only=[row for row in derived if row['sourceSampleId']not in inventory_id_set]
    for actual,expected in ((recorded,derived),(diagnostic['metadataOnlyRows'],expected_only)):
        for original,replayed in zip_longest(exact_row_tokens(actual),exact_row_tokens(expected)):
            if original!=replayed:raise ValueError('Raw metadata parser replay differs from recorded full rows/order.')
    verified=with_related_sample_evidence(result,metadata_raw)
    evidence=verified['relationshipEvidence']
    evidence['source']={**evidence['source'],'parsedRowDerivationIndependentlyVerified':True,
        'meaning':'Pinned local parser replay verifies raw-content and full parsed-row binding only; remote origin remains independently unverified.'}
    evidence['derivation']={'helperClosurePins':dict(CLOSURE_PINS),
        'inflatedMetadata':{'bytes':len(inflated),'sha256':hashlib.sha256(inflated).hexdigest()},
        'fullRows':len(derived),'rowOrder':'original literal metadataLine; relatedSamples array order unchanged'}
    return verified


def encode(result,helper):
    # Compact JSON is lossless; source pointers, every record/edge/flag retained.
    raw=(json.dumps(result,separators=(',',':'),ensure_ascii=True)+'\n').encode('utf-8')
    if len(raw)>OUTPUT_LIMIT-FAILURE_RESERVE: raise ValueError('4MiB complete graph cap; no records dropped.')
    return raw


def encode_compressed(result):
    """Lossless bounded gzip storage, not a changed graph or scientific result."""
    compressor=zlib.compressobj(wbits=31)
    chunks=[]; stored=decoded=0; digest=hashlib.sha256()
    def retain(raw):
        nonlocal stored
        if not raw: return
        stored+=len(raw)
        if stored>OUTPUT_LIMIT-FAILURE_RESERVE:
            raise ValueError('4MiB complete compressed graph cap; no records dropped.')
        chunks.append(raw)
    encoder=json.JSONEncoder(separators=(',',':'),ensure_ascii=True)
    for token in encoder.iterencode(result):
        raw=token.encode('ascii'); decoded+=len(raw)
        if decoded>DECODED_LIMIT: raise ValueError('8MiB decoded graph cap; no records dropped.')
        digest.update(raw); retain(compressor.compress(raw))
    decoded+=1
    if decoded>DECODED_LIMIT: raise ValueError('8MiB decoded graph cap; no records dropped.')
    digest.update(b'\n'); retain(compressor.compress(b'\n')); retain(compressor.flush())
    raw=b''.join(chunks)
    return raw,{'encoding':'gzip','decodedEncoding':'ascii-json','decodedBytes':decoded,
                'decodedSha256':digest.hexdigest(),'storedBytes':len(raw),
                'storedSha256':hashlib.sha256(raw).hexdigest()}


def decode_compressed(raw,metadata):
    """Bounded integrity-checked consumer for the explicit gzip artifact contract."""
    if metadata.get('encoding')!='gzip' or metadata.get('decodedEncoding')!='ascii-json':
        raise ValueError('Unknown graph encoding.')
    if len(raw)>OUTPUT_LIMIT-FAILURE_RESERVE or metadata.get('storedBytes')!=len(raw):
        raise ValueError('Compressed graph length/cap.')
    expected=metadata.get('decodedBytes')
    if type(expected) is not int or not 0<expected<=DECODED_LIMIT:
        raise ValueError('Decoded graph length/cap.')
    if hashlib.sha256(raw).hexdigest()!=metadata.get('storedSha256'):
        raise ValueError('Compressed graph digest.')
    decoder=zlib.decompressobj(wbits=31)
    decoded=decoder.decompress(raw,expected+1)
    if len(decoded)!=expected or not decoder.eof or decoder.unconsumed_tail or decoder.unused_data:
        raise ValueError('Decoded graph length/EOF/trailing data.')
    if hashlib.sha256(decoded).hexdigest()!=metadata.get('decodedSha256'):
        raise ValueError('Decoded graph digest.')
    return json.loads(decoded.decode('ascii'))


class OutputBudget:
    def __init__(self,write,limit=OUTPUT_LIMIT):
        self.write=write
        self.limit=limit
        self.reserved=0
    def publish(self,name,raw,emergency=False):
        ceiling=self.limit if emergency else self.limit-FAILURE_RESERVE
        if self.reserved+len(raw)>ceiling:
            raise ValueError('Aggregate4MiB output budget before write.')
        self.reserved+=len(raw)  # Charge before open, including partial failures.
        self.write(OUTPUT/name,raw)


def worker():
    helper,helper_reserved=load_helper()
    if os.name!='nt': raise ValueError('Fixed Windows output only.')
    for directory in (Path('D:/'),helper.ROOT): helper.I.P.R.safe_directory(directory)
    OUTPUT.mkdir(exist_ok=False); helper.I.P.R.safe_directory(OUTPUT)
    output=OutputBudget(helper.I.P.R.write_new)
    output.publish('failure-or-incomplete.json',helper.I.P.R.json_bytes({'status':'incomplete'}))
    try:
        # v1 reservation remains unchanged; v2 reduces its available allowance
        # by the helper's reservedS+1 bytes before any dataset open.
        prior_limit=helper.LIMIT
        helper.LIMIT=RAW_LIMIT-helper_reserved
        try: raw=helper.read_inputs()
        finally: helper.LIMIT=prior_limit
        probe=helper.bounded_json(raw['probe'])
        if probe['sources']['metadata.txt']['sha256']!=helper.FILES['sgdp'][1]: raise ValueError('SGDP probe pin mismatch.')
        rows=helper.parse_metadata(helper.inflate_metadata(raw['metadata']).decode('utf-8',errors='strict'))
        header=helper.bounded_json(raw['header'])['vcfHeader']
        if header.get('complete') is not True: raise ValueError('Complete header required.')
        panel=[line.split() for line in raw['panel'].decode('ascii').splitlines()[1:] if line.strip()]
        sgdp=list(helper.csv.DictReader(helper.io.StringIO(raw['sgdp'].decode('latin1')),delimiter='\t'))
        if len(sgdp)!=344: raise ValueError('SGDP census changed.')
        diagnostic=helper.reconcile(header['sourceSampleIds'],rows,helper.bounded_json(raw['candidates'])['candidateRows'],
            panel,helper.bounded_json(raw['anchor'])['publicSampleOrder'],sgdp)
        diagnostic['inputPins']={key:pin for key,(_,pin) in helper.FILES.items()}
        result=graph(diagnostic)
        result['helperSha256']=HELPER_SHA256
        result['helperClosurePins']=CLOSURE_PINS
        result['rawReadBudget']={'limit':RAW_LIMIT,'helperRequestedBytes':helper_reserved,
            'datasetRequestedBytes':sum(len(value)+1 for value in raw.values())}
        graph_raw,storage=encode_compressed(result)
        complete_raw=helper.I.P.R.json_bytes({'status':'complete','scientificAcceptance':False,
            'artifact':'evidence-graph.json.gz','storage':storage})
        # Reserve both successful publications before writing the graph.
        if output.reserved+len(graph_raw)+len(complete_raw)>OUTPUT_LIMIT-FAILURE_RESERVE:
            raise ValueError('Aggregate4MiB graph plus marker budget before write.')
        output.publish('evidence-graph.json.gz',graph_raw)
        output.publish('completed.json',complete_raw)
    except Exception as error:
        message=str(error)
        output.publish('failed.json',helper.I.P.R.json_bytes({'status':'failed','error':message[:1024],
            'errorTruncated':len(message)>1024}),emergency=True)
        raise


def supervise():
    child=subprocess.Popen([sys.executable,'-I','-S','-B',str(Path(__file__).resolve()),'--worker'],
        stdin=subprocess.DEVNULL,env={**os.environ,'BIOLENS_ID_GRAPH_SUPERVISED':'1'},
        creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    try: return child.wait(timeout=30)
    except subprocess.TimeoutExpired:
        child.kill(); child.wait(); return 124


if __name__=='__main__':
    if sys.argv[1:]==['--worker'] and os.environ.get('BIOLENS_ID_GRAPH_SUPERVISED')=='1': worker()
    elif sys.argv[1:]==['--evidence-graph-local-only']: raise SystemExit(supervise())
    else: raise SystemExit('Explicit supervised graph stage required; source is not GO.')
