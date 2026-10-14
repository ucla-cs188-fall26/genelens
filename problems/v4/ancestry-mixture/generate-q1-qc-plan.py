"""Fixed metadata-only QC-plan author. Inert import; no QC/NumPy/model calls."""
import argparse
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import subprocess
import sys
import time

HERE=pathlib.Path(__file__).resolve().parent
ARCHIVE=pathlib.Path('D:/BioLens-Verification-Archive')
MATRIX=ARCHIVE/'ancestry-mixture-q1-matrix-v1'
OUTPUT=ARCHIVE/'ancestry-mixture-q1-qc-root-plan-v1.json'
FAILURE=ARCHIVE/'ancestry-mixture-q1-qc-plan-rejected-v1.json'
MAX_READ=100*1024*1024
MAX_OUTPUT=2_000_000
SECONDS=300
THREADS=('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS')
PINS={
 'matrixSha256':'3ad21251793628ad86298d9a7b7ca46b57603dabca68609eb95472b498a27e7a',
 'matrixReceiptSha256':'2251e09808ab2c8c8daccf7add403baa7fdaf89e690a11328cded7ccb701214b',
 'matrixVerificationReceiptSha256':'468bd14c1b0ea2b08d3ed7f9cb1296734a7f7e6f9fe9a0d436ef71c54896e33d',
 'sourceAcceptanceSha256':'2f45772e77b11f4690a3afa58194f16cf0c63892ec55adc08258a0c887926ba0',
 'pedigreeAuthoritySha256':'6a9a845e5d1c6b2adda3f14082b6d39c0c0b2e707a02b4c93bde14216b5ed5e6'
}
PRODUCER_SHA256={
 'run-q1-qc-only.py':'9b54ac63992647424714cf1797ee2714efcd77268a98b51de76c13b170a3f05a',
 'q1-screen-source.py':'48f64dbf69df482f19883d88c235059ea44884b78957e103996e8ec0afe855b2',
 'q1-acceptance-gate.py':'668a8a374a73cab54bb2a2c21faa3f4081afe59e46844b070f28c968d6106b84',
 'streaming-qc.py':'62b5717881df8ce43e31a087b3ade655bd67799d58d5a9aa8b696a9f08e7a5ff',
 'qc-ledger.py':'1ba3386cfb683c4b044a274a2023053a024fe4ade075c310e8709d4ae0818f5d',
 'read-qc-ledger.py':'35eefed97598922952ef5c9b8876f886ec68916f6224383c253c1032cfdbd938',
 'kinship-screen.py':'11dd9a33312935e27a7b3af3d5bc1e5d572bb9f44426b31cba0cb9af8a004797',
 'protocol-qc.py':'d6d74cec34e822fd204ae893365bdec917124c1179c3af7dfec36a20f3f9fe6b',
 'pedigree-authority.py':'2ee4686056fefd0ad341d5d455fc2310aa118c71df5772bbfd1bbf43d2d71d2a'
}


class ReadBudget:
 def __init__(self,limit=MAX_READ): self.limit,self.bytes=limit,0
 def charge(self,amount):
  if type(amount)is not int or amount<0 or self.bytes+amount>self.limit: raise ValueError('Metadata/matrixhash read budget exceeded')
  self.bytes+=amount
 def read(self,path,maximum,digest=None):
  safe_path(path)
  size=path.stat().st_size
  if size>maximum: raise ValueError('Individual metadata byte bound')
  # Charge the entire possible request, including the extra EOF/growth probe,
  # BEFORE opening. Never let a growing file consume unaccounted input bytes.
  self.charge(size+1)
  with path.open('rb') as stream: raw=stream.read(size+1)
  if len(raw)!=size or path.stat().st_size!=size: raise ValueError('Metadata snapshot size changed')
  if digest is not None and hashlib.sha256(raw).hexdigest()!=digest: raise ValueError('Pinned metadata digest changed')
  return raw
 def file_hash(self,path,expected,size=None):
  safe_path(path); snapshot_size=path.stat().st_size
  if size is not None and snapshot_size!=size: raise ValueError('Exact physical matrix size changed')
  self.charge(snapshot_size+1)
  digest=hashlib.sha256(); count=0
  with path.open('rb') as stream:
   while count<snapshot_size:
    chunk=stream.read(min(1024*1024,snapshot_size-count))
    if not chunk: raise ValueError('Truncated physical matrix snapshot')
    count+=len(chunk); digest.update(chunk)
   if stream.read(1): raise ValueError('Extra physical matrix snapshot byte')
  if path.stat().st_size!=snapshot_size or digest.hexdigest()!=expected or size is not None and count!=size: raise ValueError('Exact physical matrix bytes changed')
  return count


def safe_path(path):
 path=pathlib.Path(path)
 for ancestor in (path,*path.parents):
  if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400): raise ValueError('Reparse authority path forbidden')
 return path


def load(name):
 spec=importlib.util.spec_from_file_location(name.replace('-','_'),HERE/(name+'.py'))
 module=importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
 return module


def validate_inputs(receipt,proof,intake,protocol,runner):
 runner.validate_matrix_proof(proof,receipt,PINS)
 if receipt.get('schema')!='biolens-q1-matrix-only/1' or receipt.get('complete')is not True or receipt.get('shape')!=[2782,23770] or receipt.get('dtype')!='uint8' or receipt.get('matrixBytes')!=66128268: raise ValueError('Exact accepted full matrix receipt')
 if receipt.get('matrixSha256')!=PINS['matrixSha256'] or receipt.get('rootAcceptanceSha256')!=PINS['sourceAcceptanceSha256']: raise ValueError('Original matrix source/hash identity')
 ids=receipt.get('sourceQualifiedIds')
 if type(ids)is not list or len(ids)!=2782 or any(type(name)is not str or not name for name in ids) or ids!=sorted(set(ids)) or sum(name.startswith('1KG:') for name in ids)!=2504 or sum(name.startswith('SGDP:') for name in ids)!=278: raise ValueError('Exact all2782 source-qualified identities')
 if hashlib.sha256(json.dumps(ids,separators=(',',':')).encode()).hexdigest()!=receipt.get('identitySha256'): raise ValueError('Original matrix identity digest')
 if intake.get('schema')!='biolens-q1-root-acceptance/1' or intake.get('approvedFor')!='caller-only-source-qc-not-fit' or intake.get('counts')!={'markers':23770,'referenceSamples':2504,'publicSamples':278} or any(type(value)is not int for value in intake['counts'].values()): raise ValueError('Exact source-QC-only intake authority')
 if receipt.get('sourceFileSha256')!=intake.get('fileSha256'): raise ValueError('Matrix source intake identity mismatch')
 if type(protocol)is not dict or set(protocol)!={'schema','approval','config'} or protocol['schema']!='biolens-approved-native-source-protocol/1' or protocol['approval']!='source-qc-only-not-fit': raise ValueError('Approved prospective QC-only protocol required')
 load('protocol-qc').validate(protocol['config'])
 canonical=json.dumps(protocol,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
 if hashlib.sha256(canonical).hexdigest()!=intake.get('protocolIdentitySha256'): raise ValueError('Original prospective protocol identity')
 return ids


def plan_document(producer_hashes):
 runner=load('run-q1-qc-only')
 if type(producer_hashes)is not dict or set(producer_hashes)!=set(runner.PRODUCER_FILES) or any(type(value)is not str or not re.fullmatch(r'[0-9a-f]{64}',value) for value in producer_hashes.values()): raise ValueError('All9 literal producer hashes required')
 if producer_hashes!=PRODUCER_SHA256: raise ValueError('Reviewed stable producer bytes required')
 return {'schema':'biolens-q1-qc-root-plan/1','approvedFor':'combined-source-qc-only-not-fit',**{key:PINS[key] for key in ('matrixReceiptSha256','matrixVerificationReceiptSha256','matrixSha256','sourceAcceptanceSha256')},'pedigree':{'directory':str(HERE/'official-pedigree-v1'),'authoritySha256':PINS['pedigreeAuthoritySha256']},'producerSourceSha256':producer_hashes}


def publish(path,value):
 safe_path(path)
 raw=json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
 if len(raw)>MAX_OUTPUT: raise ValueError('QC plan output bound')
 with path.open('xb') as output:
  if output.write(raw)!=len(raw): raise OSError('Short exclusive metadata write')
  output.flush(); os.fsync(output.fileno())
 return hashlib.sha256(raw).hexdigest()


def worker():
 started=time.monotonic()
 if any(os.environ.get(key)!='1' for key in THREADS): raise ValueError('Six child-scoped thread settings required')
 for path in (OUTPUT,FAILURE,ARCHIVE): safe_path(path)
 if OUTPUT.exists() or FAILURE.exists() or not ARCHIVE.is_dir(): raise ValueError('Exact NEW output/rejection destinations required')
 budget=ReadBudget()
 # Verify the exact frozen producer closure before invoking any loaded helper.
 hashes={name:hashlib.sha256(budget.read(HERE/name,MAX_OUTPUT,expected)).hexdigest() for name,expected in PRODUCER_SHA256.items()}
 runner=load('run-q1-qc-only')
 if runner.QC_PLAN_SHA256 is not None: raise ValueError('QC authority anchor must remain unset during metadata authorship')
 receipt=json.loads(budget.read(MATRIX/'matrix-receipt.json',MAX_OUTPUT,PINS['matrixReceiptSha256']))
 proof=json.loads(budget.read(ARCHIVE/'ancestry-mixture-q1-matrix-verification-v1.json',MAX_OUTPUT,PINS['matrixVerificationReceiptSha256']))
 intake=json.loads(budget.read(ARCHIVE/'ancestry-mixture-q1-root-acceptance-v1.json',MAX_OUTPUT,PINS['sourceAcceptanceSha256']))
 protocol_raw=budget.read(HERE/'approved-native-source-protocol-v1.json',MAX_OUTPUT,intake['fileSha256']['approvedProtocol'])
 ids=validate_inputs(receipt,proof,intake,json.loads(protocol_raw),runner)
 budget.file_hash(MATRIX/'q1-dosage.npy',PINS['matrixSha256'],66128268)
 authority=json.loads(budget.read(HERE/'official-pedigree-v1'/'authority.json',MAX_OUTPUT,PINS['pedigreeAuthoritySha256']))
 parser=load('pedigree-authority')
 panel_raw=budget.read(ARCHIVE/'ancestry-reference-1d340cd3'/'samples.panel',MAX_OUTPUT,authority['panelSha256'])
 panel_ids=[line.split()[0] for line in panel_raw.decode().splitlines()[1:] if line.strip()]
 if ['1KG:'+name for name in sorted(panel_ids)]!=[name for name in ids if name.startswith('1KG:')]: raise ValueError('Original pedigree/reference sample identity')
 pedigree_raw=None
 for name in parser.FILES:
  source=authority['sources'][name]
  if source['url']!=parser.BASE+name: raise ValueError('Original official pedigree resource URL')
  raw=budget.read(HERE/'official-pedigree-v1'/name,MAX_OUTPUT,source['sha256'])
  if name==parser.FILES[0]: pedigree_raw=raw
 parsed=parser.parse(pedigree_raw,panel_ids)
 if any(authority.get(key)!=value for key,value in parsed.items()): raise ValueError('Original official graph provenance changed')
 metadata=budget.read(HERE/'sgdp-public-probe-v2'/'metadata.txt',MAX_OUTPUT,runner.SGDP_METADATA_SHA)
 sgdp_authority=json.loads(budget.read(HERE/'sgdp-public-header-authority-v2.json',MAX_OUTPUT,runner.SGDP_AUTHORITY_SHA))
 sgdp_ids=[name[5:] for name in ids if name.startswith('SGDP:')]
 if set(sgdp_ids)!={row['headerSample'] for row in sgdp_authority['samples']}: raise ValueError('Original all278 SGDP public metadata identities')
 runner.documented_alias_graph(metadata,sgdp_ids,pedigree_raw,panel_ids,parser) # Metadata graph only: no empirical coefficient.
 document=plan_document(hashes)
 if time.monotonic()-started>SECONDS: raise TimeoutError('Late metadata authorship cannot be accepted')
 digest=publish(OUTPUT,document)
 print(json.dumps({'status':'metadata-authored-not-qc-executed','planSha256':digest,'verificationReadBudgetChargedBytes':budget.bytes,'chargedBytesScope':'Conservative requested snapshot bytes plus one EOF probe per file, reserved before IO','elapsedSeconds':time.monotonic()-started,'qcStarted':False,'fitApproved':False,'anchorChanged':False}))
 return document


if __name__=='__main__':
 parser=argparse.ArgumentParser(); parser.add_argument('--child',action='store_true'); parser.add_argument('--author-metadata-only',action='store_true',required=True); args=parser.parse_args()
 if args.child:
  try: worker()
  except Exception as error:
   if not FAILURE.exists(): publish(FAILURE,{'status':'rejected','qcStarted':False,'fitApproved':False,'error':repr(error)[:20000]})
   raise
  raise SystemExit(0)
 safe_path(OUTPUT); safe_path(FAILURE)
 if OUTPUT.exists() or FAILURE.exists(): raise ValueError('Never overwrite metadata plan or rejection')
 env=dict(os.environ)
 for key in THREADS: env[key]='1'
 try: result=subprocess.run([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'--child','--author-metadata-only'],env=env,timeout=SECONDS)
 except subprocess.TimeoutExpired:
  if not FAILURE.exists(): publish(FAILURE,{'status':'rejected-hard300s','qcStarted':False,'fitApproved':False,'partialOutputRetained':True})
  raise
 raise SystemExit(result.returncode)
