"""Future combined-source QC-only process. No authority or execution by import."""
import argparse
import hashlib
import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import time
import re
import shutil
import csv
import io
import math

HERE = pathlib.Path(__file__).resolve().parent
ARCHIVE = pathlib.Path('D:/BioLens-Verification-Archive')
DEST = ARCHIVE/'ancestry-mixture-q1-qc-v1'
PLAN = ARCHIVE/'ancestry-mixture-q1-qc-root-plan-v1.json'
_authority_spec=importlib.util.spec_from_file_location('qc_root_authority',HERE/'q1-qc-root-authority.py')
_authority=importlib.util.module_from_spec(_authority_spec); _authority_spec.loader.exec_module(_authority)
QC_PLAN_SHA256 = _authority.QC_PLAN_SHA256
LIMIT = 512*1024*1024
SECONDS = 300
THREADS = ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS')
HASH = re.compile(r'^[0-9a-f]{64}$')
PRODUCER_FILES = ('run-q1-qc-only.py','q1-screen-source.py','q1-acceptance-gate.py','streaming-qc.py','qc-ledger.py','read-qc-ledger.py','kinship-screen.py','protocol-qc.py','pedigree-authority.py')
SGDP_METADATA_SHA = '1e4f0076ddadc57ce9feb252c1f9a782ea9d5ba4e6606627fcd60e9c5bf2ef33'
SGDP_AUTHORITY_SHA = '03eabce775cf26a8e93c83a5a03c27d8c6c4958768e7ed346b01797ba288bbb1'


def documented_alias_graph(metadata,sgdp_ids,pedigree_raw,panel_ids,parser):
 """Declared repository aliases, not independently proven molecular identity.

 Map only literal documented aliases; unavailable relatives remain unknown.
 Every original pedigree node participates in parsing so outside-panel bridges
 are retained before projecting components onto the combined cohort.
 """
 # Match the original independently pinned public metadata parser: Latin1.
 # Repository identifiers themselves must remain exact ASCII namespace tokens.
 rows=list(csv.DictReader(io.StringIO(metadata.decode('latin1')),delimiter='\t'))
 if len(rows)>1000 or type(sgdp_ids)is not list or any(type(name)is not str for name in sgdp_ids): raise ValueError('Bounded declared sample metadata required')
 lookup={row['SGDP_ID']+'.DG':row for row in rows}
 if len(lookup)!=len(rows) or any(name not in lookup for name in sgdp_ids): raise ValueError('Exact public SGDP identity mapping required')
 names={name:{'1KG:'+name} for name in panel_ids}; alias_receipts=[]
 for sample in sgdp_ids:
  row=lookup[sample]
  if row.get('Embargo')!='FullyPublic' or row.get('SGDP-lite category: X=FullyPublic, Y=SignedLetterNoDelay, Z=SignedLetterDelay, DO_NOT_USE=do.not.use')!='X': raise ValueError('Nonpublic metadata sample')
  tokens=re.split(r'[\s,;/]+',row['Sample_ID']+';'+row['Sample_ID(Aliases)'])
  if any(re.search(r'(?:HGDP|HG|NA)\d+',token) and not re.fullmatch(r'(?:HGDP|HG|NA)\d+',token) for token in tokens): raise ValueError('Ambiguous repository alias token')
  aliases=sorted(set(token for token in tokens if re.fullmatch(r'(?:HGDP|HG|NA)\d+',token)))
  alias_receipts.append({'sample':'SGDP:'+sample,'declaredRepositoryAliases':aliases})
  for alias in aliases: names.setdefault(alias,set()).add('SGDP:'+sample)
 all_pedigree_ids={row.split('\t')[1] for row in pedigree_raw.decode().splitlines()[1:] if row.strip()}
 universe=panel_ids+sorted(all_pedigree_ids-set(panel_ids))
 parsed=parser.parse(pedigree_raw,universe)
 concerns={item['sample'] for key in ('comments','relationAnnotations') for item in parsed.get(key,[])}
 groups=[component for component in parsed['relatedComponents']]+[[i] for i in range(len(universe))]
 edges=set(); excluded=set()
 for group in groups:
  members=sorted({member for index in group for member in names.get(universe[index],())})
  edges.update((members[0],member) for member in members[1:])
  if concerns.intersection(universe[index] for index in group): excluded.update(members)
 # Identical declared repository IDs also link SGDP people not in1KG pedigree.
 for members in names.values():
  ordered=sorted(members); edges.update((ordered[0],member) for member in ordered[1:])
 unmatched=sorted(set(names)-all_pedigree_ids-set(panel_ids))
 return {'edges':sorted(edges),'concernExcludedIds':sorted(excluded),'aliasReceipts':alias_receipts,'aliasesWithoutPedigreeCoverage':unmatched,'scope':'Declared repository identity and official pedigree bridges; unlisted SGDP relationships remain unknown, not unrelated'}


def validate_qc_receipt(report):
 if type(report)is not dict or report.get('schema')!='biolens-q1-combined-source-qc/1' or report.get('complete')is not True: raise ValueError('Complete combined QC report required')
 for key,value in {'markerCount':23770,'sampleCount':2782,'expectedPairs':3868371,'processedPairs':3868371}.items():
  if type(report.get(key))is not int or report[key]!=value: raise ValueError('Exact original full QC census required')
 if type(report.get('unknownPairs'))is not int or not 0<=report['unknownPairs']<=3868371: raise ValueError('Literal unknown-pair counts required')
 if any(report.get(key)is not False for key in ('fitApproved','partitioned','frequenciesFitted','calibrationEvaluated','finalTestEvaluated')): raise ValueError('QC-only scope required')
 if report.get('independentBinaryVerification')!=report.get('durableReceipt'): raise ValueError('Independent full binary proof required')
 proof=report['durableReceipt']
 if type(proof)is not dict or proof.get('complete')is not True or type(proof.get('durableCount'))is not int or proof['durableCount']!=3868371 or type(proof.get('combinedBytes'))is not int or not 0<=proof['combinedBytes']<=LIMIT: raise ValueError('Durable full census/budget required')
 if type(report.get('elapsedSeconds')) not in (int,float) or not math.isfinite(report['elapsedSeconds']) or not 0<=report['elapsedSeconds']<=SECONDS: raise ValueError('Bounded QC elapsed time required')
 if any(type(report.get(key))is not str or not HASH.fullmatch(report[key]) for key in ('matrixSha256','matrixReceiptSha256','rootPlanSha256')): raise ValueError('Exact QC source digests required')
 return True


def publish_metadata(path,value,reserved):
 raw=json.dumps(value,separators=(',',':'),allow_nan=False).encode()
 used=sum(item.stat().st_size for item in path.parent.iterdir() if item.is_file())
 if len(raw)>8_000_000 or reserved+used+len(raw)>LIMIT: raise ValueError('Combined QC evidence budget')
 with path.open('xb') as output:
  if output.write(raw)!=len(raw): raise OSError('Short QC metadata write')
  output.flush(); os.fsync(output.fileno())
 return hashlib.sha256(raw).hexdigest()


def validate_matrix_proof(proof,receipt,plan):
 if type(proof)is not dict or proof.get('schema')!='biolens-q1-matrix-verification/1' or proof.get('matrixVerificationPassed')is not True: raise ValueError('Independent matrix verification required')
 for key in ('matrixReceiptSha256','matrixSha256'):
  if proof.get(key)!=plan[key]: raise ValueError('Matrix verification identity mismatch')
 if proof.get('sourceAcceptanceSha256')!=plan['sourceAcceptanceSha256'] or proof.get('identitySha256')!=receipt['identitySha256']: raise ValueError('Matrix verification source/order mismatch')
 if proof.get('shape')!=[2782,23770] or any(type(value)is not int for value in proof['shape']) or type(proof.get('cells'))is not int or proof['cells']!=2782*23770: raise ValueError('Literal full verification dimensions required')
 if proof.get('dosageCounts')!=receipt.get('dosageCounts') or set(proof['dosageCounts'])!={'0','1','2','3'} or any(type(n)is not int or n<0 for n in proof['dosageCounts'].values()) or sum(proof['dosageCounts'].values())!=proof['cells']: raise ValueError('Exact full literal dosage census required')
 if any(proof.get(key)is not False or receipt.get(key)is not False for key in ('qcStarted','fitApproved','calibrationEvaluated','finalTestEvaluated')): raise ValueError('Matrix-only flags required')
 return True


def load(name):
 spec = importlib.util.spec_from_file_location(name.replace('-','_'),HERE/(name+'.py'))
 module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
 return module


def sha(path):
 with pathlib.Path(path).open('rb') as stream: return hashlib.file_digest(stream,'sha256').hexdigest()


def bounded_json(path,limit=2_000_000):
 with pathlib.Path(path).open('rb') as source: raw=source.read(limit+1)
 if len(raw)>limit: raise ValueError('QC authority metadata byte bound')
 return json.loads(raw)


def fixed_path(value,parent):
 path=pathlib.Path(value)
 if not path.is_absolute() or path.resolve(strict=True).parent != parent.resolve(strict=True): raise ValueError('Exact owned source directory required')
 for ancestor in (path,*path.parents):
  if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400): raise ValueError('Reparse source forbidden')
 return path


def verify_plan():
 # This MUST reject before any data/metadata access when not separately approved.
 if QC_PLAN_SHA256 is None: raise ValueError('Post-matrix QC stage has no root authority')
 if not isinstance(QC_PLAN_SHA256,str) or not HASH.fullmatch(QC_PLAN_SHA256): raise ValueError('Invalid root QC anchor')
 fixed_path(PLAN,ARCHIVE)
 if sha(PLAN)!=QC_PLAN_SHA256: raise ValueError('Changed root QC plan')
 plan=bounded_json(PLAN)
 keys={'schema','approvedFor','matrixReceiptSha256','matrixVerificationReceiptSha256','matrixSha256','sourceAcceptanceSha256','pedigree','producerSourceSha256'}
 if type(plan)is not dict or set(plan)!=keys or plan['schema']!='biolens-q1-qc-root-plan/1' or plan['approvedFor']!='combined-source-qc-only-not-fit': raise ValueError('Exact separate QC approval required')
 if type(plan['producerSourceSha256'])is not dict or set(plan['producerSourceSha256'])!=set(PRODUCER_FILES): raise ValueError('Exact producer dependency pins required')
 for name,digest in plan['producerSourceSha256'].items():
  if type(digest)is not str or not HASH.fullmatch(digest) or sha(HERE/name)!=digest: raise ValueError('Changed QC producer dependency')
 matrix_root=ARCHIVE/'ancestry-mixture-q1-matrix-v1'
 receipt_path=fixed_path(matrix_root/'matrix-receipt.json',matrix_root)
 proof_path=fixed_path(ARCHIVE/'ancestry-mixture-q1-matrix-verification-v1.json',ARCHIVE)
 if sha(receipt_path)!=plan['matrixReceiptSha256'] or sha(proof_path)!=plan['matrixVerificationReceiptSha256']: raise ValueError('Changed matrix receipt/independent verification')
 receipt=bounded_json(receipt_path); proof=bounded_json(proof_path)
 if receipt.get('schema')!='biolens-q1-matrix-only/1' or receipt.get('complete')is not True or receipt.get('shape')!=[2782,23770] or receipt.get('dtype')!='uint8' or receipt.get('matrixSha256')!=plan['matrixSha256'] or receipt.get('rootAcceptanceSha256')!=plan['sourceAcceptanceSha256']: raise ValueError('Exact full accepted Q1 matrix required')
 validate_matrix_proof(proof,receipt,plan)
 ids=receipt.get('sourceQualifiedIds')
 if type(ids)is not list or len(ids)!=2782 or any(type(value)is not str or not value for value in ids) or ids!=sorted(set(ids)): raise ValueError('Exact combined ordered2782 identities')
 if sum(value.startswith('1KG:') for value in ids)!=2504 or sum(value.startswith('SGDP:') for value in ids)!=278: raise ValueError('Original two-source dimensions required')
 matrix_path=fixed_path(matrix_root/'q1-dosage.npy',matrix_root)
 if sha(matrix_path)!=plan['matrixSha256'] or receipt.get('matrixBytes')!=matrix_path.stat().st_size: raise ValueError('Changed full matrix bytes')
 return plan,receipt,ids,matrix_path


def official_edges(plan,ids):
 """Parse original pedigree authority again, never accept client edge lists."""
 provenance=plan['pedigree']
 if type(provenance)is not dict or set(provenance)!={'directory','authoritySha256'}: raise ValueError('Pinned original pedigree authority required')
 directory=pathlib.Path(provenance['directory'])
 if directory.resolve(strict=True)!=(HERE/'official-pedigree-v1').resolve(strict=True): raise ValueError('Exact existing pinned pedigree directory')
 authority_path=fixed_path(directory/'authority.json',directory)
 if sha(authority_path)!=provenance['authoritySha256']: raise ValueError('Changed pedigree authority')
 authority=bounded_json(authority_path); parser=load('pedigree-authority')
 reference=ARCHIVE/'ancestry-reference-1d340cd3'
 panel_path=fixed_path(reference/'samples.panel',reference)
 if authority.get('panelSha256')!=sha(panel_path): raise ValueError('Pedigree reference identity mismatch')
 panel_ids=[row.split()[0] for row in panel_path.read_text().splitlines()[1:] if row.strip()]
 if sorted('1KG:'+value for value in panel_ids)!=[value for value in ids if value.startswith('1KG:')]: raise ValueError('Pedigree all2504 sample membership mismatch')
 for name in parser.FILES:
  source=authority['sources'][name]; path=fixed_path(directory/name,directory)
  if source.get('url')!=parser.BASE+name or source.get('sha256')!=sha(path): raise ValueError('Changed original pedigree resource')
 parsed=parser.parse((directory/parser.FILES[0]).read_bytes(),panel_ids)
 if any(authority.get(key)!=value for key,value in parsed.items()): raise ValueError('Pedigree original graph mismatch')
 metadata_path=fixed_path(HERE/'sgdp-public-probe-v2'/'metadata.txt',HERE/'sgdp-public-probe-v2')
 sgdp_authority_path=fixed_path(HERE/'sgdp-public-header-authority-v2.json',HERE)
 if sha(metadata_path)!=SGDP_METADATA_SHA or sha(sgdp_authority_path)!=SGDP_AUTHORITY_SHA: raise ValueError('Changed original public SGDP metadata/identity')
 sgdp_authority=bounded_json(sgdp_authority_path)
 sgdp_ids=[value[5:] for value in ids if value.startswith('SGDP:')]
 if set(sgdp_ids)!={row['headerSample'] for row in sgdp_authority['samples']}: raise ValueError('Public SGDP exact sample membership')
 alias_graph=documented_alias_graph(metadata_path.read_bytes(),sgdp_ids,(directory/parser.FILES[0]).read_bytes(),panel_ids,parser)
 edges=alias_graph['edges']
 if len(edges)>100000: raise ValueError('Official edge bound')
 concern_ids={item['sample'] for key in ('comments','relationAnnotations') for item in parsed.get(key,[])}
 concerned_roots=set()
 for component in parsed['relatedComponents']:
  names=[panel_ids[index] for index in component]
  if concern_ids.intersection(names): concerned_roots.update(names)
 concern_ids.update(concerned_roots)
 provenance={**provenance,'sources':authority['sources'],'comments':parsed.get('comments',[]),'relationAnnotations':parsed.get('relationAnnotations',[]),'externalRelationIds':parsed.get('externalRelationIds',[]),'officialComponents':[[ '1KG:'+panel_ids[index] for index in component] for component in parsed['relatedComponents']],'sgdpMetadataSha256':SGDP_METADATA_SHA,'sgdpAuthoritySha256':SGDP_AUTHORITY_SHA,'declaredAliasGraph':alias_graph,'scope':'Official pedigree and declared repository aliases; SGDP unlisted relatedness remains unknown'}
 return {'edges':edges,'provenance':provenance,'concernExcludedIds':sorted(set(alias_graph['concernExcludedIds'])|{'1KG:'+name for name in concern_ids if '1KG:'+name in ids})}


def worker():
 if any(os.environ.get(key)!='1' for key in THREADS): raise ValueError('Six scoped single-thread settings required')
 started=time.monotonic(); plan,receipt,ids,matrix_path=verify_plan()
 if DEST.exists(): raise ValueError('New fixed QC destination required; no retry')
 if DEST.resolve(strict=False).parent!=ARCHIVE.resolve(strict=True): raise ValueError('Exact QC destination required')
 for ancestor in (DEST,*DEST.parents):
  if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400): raise ValueError('Reparse QC destination forbidden')
 if shutil.disk_usage(ARCHIVE).free<LIMIT: raise ValueError('QC reserved disk unavailable')
 q1=load('q1-screen-source'); consumer=load('streaming-qc'); ledger_module=load('qc-ledger'); reader=load('read-qc-ledger')
 token=q1.ROOT_GATE.verify_root_acceptance()
 if token.acceptance_sha256!=plan['sourceAcceptanceSha256']: raise ValueError('Changed approved source intake')
 graph=official_edges(plan,ids); edges,pedigree=graph['edges'],graph['provenance']
 matrix=q1.np.load(matrix_path,mmap_mode='r',allow_pickle=False)
 if matrix.shape!=(2782,23770) or matrix.dtype!=q1.np.uint8 or matrix.flags.writeable: raise ValueError('Exact readonly full Q1 matrix required')
 counts={}
 for index,name in enumerate(ids):
  row=matrix[index]
  if q1.np.any(row>3): raise ValueError('Malformed literal Q1 dosage')
  counts[name]={'called':int(q1.np.count_nonzero(row!=3)),'hets':int(q1.np.count_nonzero(row==1))}
 # Combined reservation includes existing matrix, all binary pairs, summary and
 # independent proof; do not reset the512MiB denominator between stages.
 source_reserved=matrix_path.stat().st_size+(matrix_path.parent/'matrix-receipt.json').stat().st_size+(ARCHIVE/'ancestry-mixture-q1-matrix-verification-v1.json').stat().st_size
 ledger=ledger_module.Ledger(DEST,ids,q1.protocol.PROPOSED,source_reserved+8_000_000)
 try:
  remaining=SECONDS-(time.monotonic()-started)
  if remaining<=0: raise TimeoutError('No remaining complete-QC watchdog budget')
  result=consumer.consume(counts,q1.pair_rows(ids,matrix,edges),q1.protocol.PROPOSED,ledger,ledger.finalize,known_edges=edges,wall_seconds=remaining,concern_excluded=graph['concernExcludedIds'])
  expected=2782*2781//2
  if result['processedPairs']!=expected: raise ValueError('All3,868,371 pairs required')
  verified=reader.verify(DEST,ids,q1.protocol.PROPOSED,receipt['identitySha256'])
  q1.ROOT_GATE.reverify(token)
  repeated_plan,repeated_receipt,repeated_ids,repeated_path=verify_plan()
  if repeated_plan!=plan or repeated_receipt!=receipt or repeated_ids!=ids or repeated_path!=matrix_path or official_edges(repeated_plan,repeated_ids)!=graph: raise ValueError('Source/plan/pedigree changed during QC')
  if time.monotonic()-started>SECONDS: raise TimeoutError('Late full QC cannot be accepted')
  result.update(schema='biolens-q1-combined-source-qc/1',complete=True,markerCount=23770,sampleCount=2782,expectedPairs=expected,sampleCounts=counts,matrixSha256=plan['matrixSha256'],matrixReceiptSha256=plan['matrixReceiptSha256'],rootPlanSha256=QC_PLAN_SHA256,pedigree=pedigree,independentBinaryVerification=verified,elapsedSeconds=time.monotonic()-started,partitioned=False,frequenciesFitted=False,calibrationEvaluated=False,finalTestEvaluated=False)
  result['elapsedScope']='worker-through-first-binary-proof; excludes final acceptance validation'
  result['rootAuthoritySourceSha256']=sha(HERE/'q1-qc-root-authority.py')
  validate_qc_receipt(result)
  publish_metadata(DEST/'qc-report.json',result,source_reserved)
  return result
 except Exception as error:
  ledger.close()
  publish_metadata(DEST/'qc-rejected.json',{'complete':False,'fitApproved':False,'error':repr(error)[:20000],'stagedPairs':ledger.staged,'durablePairs':ledger.durable},source_reserved)
  raise


def accept_saved(plan,receipt,ids,matrix_path):
 # This full independent read executes INSIDE the one watchdog child, never
 # as unbounded post-child work outside the declared overall300s stage.
 if {item.name for item in DEST.iterdir()}!={'pairs.bin','complete.json','qc-report.json'}: raise ValueError('Unexpected/rejected QC artifact tree')
 report=bounded_json(DEST/'qc-report.json',8_000_000); validate_qc_receipt(report)
 actual_footer=bounded_json(DEST/'complete.json',65536)
 if actual_footer!=report['durableReceipt'] or sha(DEST/'pairs.bin')!=actual_footer['sha256'] or (DEST/'pairs.bin').stat().st_size!=actual_footer['binaryBytes']: raise ValueError('Actual final binary/footer identity changed')
 if report['matrixSha256']!=plan['matrixSha256'] or report['matrixReceiptSha256']!=plan['matrixReceiptSha256'] or report['rootPlanSha256']!=QC_PLAN_SHA256: raise ValueError('Foreign QC source report')
 reserved=matrix_path.stat().st_size+(matrix_path.parent/'matrix-receipt.json').stat().st_size+(ARCHIVE/'ancestry-mixture-q1-matrix-verification-v1.json').stat().st_size
 if reserved+sum(item.stat().st_size for item in DEST.iterdir())>LIMIT: raise ValueError('Actual combined QC artifact budget')
 reader=load('read-qc-ledger')
 if reader.verify(DEST,ids,load('protocol-qc').PROPOSED,receipt['identitySha256'])!=report['durableReceipt']: raise ValueError('Full canonical binary verification failed')
 verify_plan()
 return report


def finish_acceptance(plan,receipt,ids,matrix_path,reserved,started):
 try:
  report=accept_saved(plan,receipt,ids,matrix_path)
  elapsed=time.monotonic()-started
  if elapsed>SECONDS: raise TimeoutError('Full validation completion exceeded stage watchdog')
  acceptance={'schema':'biolens-q1-qc-stage-acceptance/1','complete':True,'fitApproved':False,'qcReportSha256':sha(DEST/'qc-report.json'),'binarySha256':report['durableReceipt']['sha256'],'rootPlanSha256':QC_PLAN_SHA256,'elapsedSecondsThroughFinalValidation':elapsed,'scope':'Full QC artifact acceptance only; not ancestry accuracy or fit approval'}
  publish_metadata(DEST/'qc-acceptance.json',acceptance,reserved)
  if {item.name for item in DEST.iterdir()}!={'pairs.bin','complete.json','qc-report.json','qc-acceptance.json'}: raise ValueError('Late rejected/unexpected QC artifact')
  return acceptance
 except Exception as error:
  if DEST.is_dir(): publish_metadata(DEST/'acceptance-rejected.json',{'complete':False,'fitApproved':False,'error':repr(error)[:20000],'stage':'post-publication-acceptance','originalReportRetained':True},reserved)
  raise


if __name__=='__main__':
 parser=argparse.ArgumentParser(); parser.add_argument('--child',action='store_true'); parser.add_argument('--run-qc-only',action='store_true',required=True); args=parser.parse_args()
 if args.child:
  child_started=time.monotonic()
  child_plan,child_receipt,child_ids,child_path=verify_plan()
  child_reserved=child_path.stat().st_size+(child_path.parent/'matrix-receipt.json').stat().st_size+(ARCHIVE/'ancestry-mixture-q1-matrix-verification-v1.json').stat().st_size
  worker()
  finish_acceptance(child_plan,child_receipt,child_ids,child_path,child_reserved,child_started)
  raise SystemExit(0)
 outer_started=time.monotonic()
 plan,receipt,ids,matrix_path=verify_plan()  # Missing anchor fails before file access.
 source_reserved=matrix_path.stat().st_size+(matrix_path.parent/'matrix-receipt.json').stat().st_size+(ARCHIVE/'ancestry-mixture-q1-matrix-verification-v1.json').stat().st_size
 env=dict(os.environ)
 for key in THREADS: env[key]='1'
 try:
  remaining=SECONDS-(time.monotonic()-outer_started)
  if remaining<=0: raise subprocess.TimeoutExpired('preflight',SECONDS)
  result=subprocess.run([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'--child','--run-qc-only'],env=env,timeout=remaining)
  if time.monotonic()-outer_started>SECONDS: raise subprocess.TimeoutExpired('late acceptance',SECONDS)
 except subprocess.TimeoutExpired:
  if DEST.is_dir():
   publish_metadata(DEST/'external-deadline.json',{'complete':False,'fitApproved':False,'partialEvidenceRetained':True,'error':'Hard300s full QC deadline; no subset acceptance or retry'},source_reserved)
  raise
 raise SystemExit(result.returncode)
