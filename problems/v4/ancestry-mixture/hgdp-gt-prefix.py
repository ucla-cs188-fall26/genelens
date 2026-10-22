"""Pure bounded first-record inspection of supplied stored BGZF prefix bytes.

No CLI/data IO/network. Existing codec module imports source definitions only;
its acquisition/inspection workers are guarded and are NEVER called here.
No cross-assembly join, donor eligibility or ancestry inference is performed.
"""
import hashlib
import importlib.util
import json
from pathlib import Path
import re

_spec=importlib.util.spec_from_file_location('hgdp_prefix_codec',Path(__file__).with_name('inspect-local-chr22-header-index.py'))
CODEC=importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(CODEC)
MAX_STORED=128*1024
MAX_INFLATED=2*1024*1024
MAX_RECORD=512*1024
EXPECTED_SAMPLES=4151
MAX_ID_BYTES=256
MAX_MAPPING_BYTES=128*1024


def digest(raw):
 return hashlib.sha256(raw).hexdigest()


def mapping_bytes(mapping):
 return json.dumps(mapping,sort_keys=True,separators=(',',':'),ensure_ascii=True).encode('ascii')


def literal_format_field(record,requested_id,key):
 """Look up one declared positional field, without QC interpretation.

Unknown requested samples or undeclared keys raise KeyError; absence only
describes a trailing field omitted from that requested sample's literal cell.
"""
 if key not in record['format']:raise KeyError(key)
 values=record['formatEvidence'][requested_id]['values'];index=record['format'].index(key)
 return {'present':index<len(values),'literal':values[index] if index<len(values) else None}


def genotype(gt,allele_count):
 """Literal diploid representation; missing is never converted into dosage0."""
 if gt=='.':return {'status':'missing','GT':gt,'dosage':None,'phased':None}
 match=re.fullmatch(r'(\.|0|[1-9][0-9]*)([/|])(\.|0|[1-9][0-9]*)',gt)
 if not match:raise ValueError('Invalid or unsupported non-diploid GT syntax')
 first,separator,second=match.groups();alleles=(first,second)
 for allele in alleles:
  if allele!='.' and (len(allele)>8 or int(allele)>=allele_count):raise ValueError('GT allele index outside literal REF/ALT')
 if '.' in alleles:
  return {'status':'missing' if first==second=='.' else 'partial-missing','GT':gt,'dosage':None,'phased':separator=='|'}
 if allele_count!=2:return {'status':'unsupported-multiallelic','GT':gt,'dosage':None,'phased':separator=='|'}
 return {'status':'called','GT':gt,'dosage':int(first)+int(second),'phased':separator=='|'}


def inspect_prefix(stored,requested_ids,*,source_assembly,stored_sha256,source_id_map=None,mapping_sha256=None):
 """Only first NEWLINE-terminated variant row is interpreted (record bound1).

Expected4151sample header is fixed to retained HGDP/TGP source. Nonidentity
mapping requires exact caller-pinned mapping bytes; that pin authenticates a
supplied mapping, not biological donor identity. Missing IDs are reported.
"""
 if type(stored) is not bytes or not stored or len(stored)>MAX_STORED:raise ValueError('Stored prefix byte bound')
 if source_assembly!='GRCh38':raise ValueError('Only literal source GRCh38; no liftover/join')
 if type(stored_sha256) is not str or digest(stored)!=stored_sha256:raise ValueError('Stored source byte digest mismatch')
 if type(requested_ids) is not list or not requested_ids or len(requested_ids)>1000 or any(type(s) is not str or len(s)>MAX_ID_BYTES or not re.fullmatch(r'HGDP[0-9]+',s) for s in requested_ids) or len(set(requested_ids))!=len(requested_ids):raise ValueError('Exact unique bounded requested HGDP IDs required')
 if source_id_map is None:
  if mapping_sha256 is not None:raise ValueError('Mapping digest without explicit mapping')
  mapping={s:s for s in requested_ids}
 else:
  if type(source_id_map) is not dict or len(source_id_map)>1000 or any(type(k) is not str or len(k)>MAX_ID_BYTES for k in source_id_map) or set(source_id_map)!=set(requested_ids) or any(type(s) is not str or not s or len(s)>MAX_ID_BYTES or any(c.isspace() for c in s) for s in source_id_map.values()) or len(set(source_id_map.values()))!=len(source_id_map):raise ValueError('Exact bounded injective source ID mapping required')
  # ensure_ascii JSON escapes each Unicode code point in at most12bytes;
  # count exact encoded size without constructing potentially huge JSON first.
  def encoded_string_size(value):
   size=2
   for character in value:
    point=ord(character)
    size+=2 if character in ('"','\\','\b','\f','\n','\r','\t') else 6 if point<32 or 127<=point<=65535 else 12 if point>65535 else 1
   return size
  encoded_size=2+max(0,len(source_id_map)-1)+sum(encoded_string_size(k)+1+encoded_string_size(v) for k,v in source_id_map.items())
  if encoded_size>MAX_MAPPING_BYTES:raise ValueError('Canonical source mapping byte bound')
  mapping=dict(source_id_map)
  if type(mapping_sha256) is not str or digest(mapping_bytes(mapping))!=mapping_sha256:raise ValueError('Explicit source ID mapping pin required')
 inflated,blocks=CODEC.bgzf(stored,prefix=True,limit=MAX_INFLATED)
 header=CODEC.vcf_header(inflated)
 result={'schema':'biolens-hgdp-first-gt-prefix/1','sourceAssembly':'GRCh38','sourceAssemblyBasis':'caller-declared; header/reference provenance not independently verified','sourceAssemblyVerified':False,'sourceContig':'chr22',
         'sourceSha256':stored_sha256,'mappingSha256':mapping_sha256,'blocks':blocks,'headerComplete':header['complete'],
         'recordLimit':1,'recordsParsed':0,'status':'incomplete-header','missingRequestedIds':[],
         'donorIdentitiesVerified':False,'eligibilityAssessed':False,'scientificAcceptance':False,'fitApproved':False,
         'scope':'Only complete BGZF members and first complete VCF row; remainder is not record-validated.'}
 if not header['complete']:return result
 names=header['sourceSampleIds']
 if len(names)!=EXPECTED_SAMPLES:raise ValueError('Exact original4151sample header required')
 if any(any(c.isspace() for c in name) for name in names):raise ValueError('Invalid source sample ID whitespace')
 result['headerSampleCount']=len(names)
 # Preserve declarations literally, without interpreting Number/Type or QC.
 result['formatDeclarations']=[line for line in header['metadata'] if line.startswith('##FORMAT=')]
 result['missingRequestedIds']=[s for s in requested_ids if mapping[s] not in names]
 offset=header['headerBytes'];newline=inflated.find(b'\n',offset)
 if newline<0:
  tail=inflated[offset:]
  if len(tail)>MAX_RECORD:raise ValueError('Incomplete first VCF row byte bound')
  if blocks['canonicalEof'] and tail:raise ValueError('Complete BGZF EOF with unterminated VCF row')
  result.update(status='no-record-at-complete-eof' if blocks['canonicalEof'] else 'incomplete-first-record',recordTailBytes=len(tail))
  return result
 if newline+1-offset>MAX_RECORD:raise ValueError('First VCF row byte bound')
 line=inflated[offset:newline]
 if line.endswith(b'\r'):line=line[:-1]
 if b'\r' in line or b'\0' in line:raise ValueError('Invalid VCF row control byte')
 fields=line.decode('ascii').split('\t')
 if len(fields)!=9+EXPECTED_SAMPLES:raise ValueError('Exact VCF row/header width required')
 chrom,pos,identifier,ref,alt,qual,filter_value,info,format_value=fields[:9]
 if chrom!='chr22' or not re.fullmatch(r'[1-9][0-9]*',pos) or len(pos)>10 or int(pos)>2**31-1:raise ValueError('Literal chr22 POS1 required')
 if not re.fullmatch(r'[ACGT]+',ref) or len(ref)>10000:raise ValueError('Literal supported REF required')
 alternatives=alt.split(',')
 if not alternatives or len(alternatives)>100 or any(not re.fullmatch(r'[ACGT]+',a) or len(a)>10000 or a==ref for a in alternatives) or len(set(alternatives))!=len(alternatives):raise ValueError('Literal nonduplicate ALT required; symbolic alleles unsupported')
 formats=format_value.split(':')
 if any(not f or not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*',f) for f in formats) or len(set(formats))!=len(formats):raise ValueError('Invalid/duplicate FORMAT key')
 record={'chrom':chrom,'position1':int(pos),'coordinateConvention':'VCF POS1, source GRCh38; no mapped position',
         'sourceAssemblyVerified':False,'id':identifier,'reference':ref,'alternate':alt,'quality':qual,'filter':filter_value,'info':info,'format':formats,'samples':{},'formatEvidence':{}}
 # Parallel evidence only: old genotype dictionaries and their validation stay
 # unchanged. A whole-cell '.' remains literal in its first positional field;
 # absent trailing fields are not invented or interpreted as QC/missing calls.
 source_columns={name:index for index,name in enumerate(names)}
 for requested in requested_ids:
  source=mapping[requested]
  if source not in source_columns:continue
  cell=fields[9+source_columns[source]];parts=cell.split(':')
  # Shared FORMAT keys + provided values only: no keys-by-samples expansion.
  record['formatEvidence'][requested]={'sourceSampleId':source,'rawCell':cell,'values':parts}
 if 'GT' not in formats:
  result.update(status='unsupported-no-GT',recordsParsed=1,record=record)
  return result
 gt_index=formats.index('GT');parsed={}
 for name,cell in zip(names,fields[9:]):
  parts=cell.split(':')
  if len(parts)>len(formats) or any(not part for part in parts):raise ValueError('Malformed sample FORMAT values')
  if cell=='.':value=genotype('.',len(alternatives)+1)
  else:
   if gt_index>=len(parts):raise ValueError('Missing declared GT field; not an explicit missing call')
   value=genotype(parts[gt_index],len(alternatives)+1)
  parsed[name]=value
 for requested in requested_ids:
  source=mapping[requested]
  if source in parsed:record['samples'][requested]={'sourceSampleId':source,**parsed[source]}
 status='unsupported-multiallelic' if len(alternatives)!=1 else 'record-parsed'
 result.update(status=status,recordsParsed=1,record=record)
 return result
