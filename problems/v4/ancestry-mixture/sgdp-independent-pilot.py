"""Source-only exact20 semantic pilot; explicit runner GO required before use.

Never downloads data. Reuses producer framing/selection with declared dependence;
only native genotype semantics are independently decoded. No calibration/fit.
"""
import argparse,collections,hashlib,importlib.util,json,math,numbers,os,pathlib,re,struct,subprocess,sys,time,traceback
HERE=pathlib.Path(__file__).parent
def load(name,path):
 spec=importlib.util.spec_from_file_location(name,path);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
native=load('independent_bcf',HERE/'independent-bcf-semantics.py')
stream=load('sgdp_opaque_stream',HERE/'sgdp-stream.py')
bcf=stream.bcf
SOURCE_ROOT=pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-sgdp-full23770-v1')
PRIOR_ROOT=pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-sgdp-transport16-v2')
DESTINATION=pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-independent-semantic-pilot20-v1')
PRELAUNCH_ROOT=pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-independent-semantic-pilot20-prelaunch-v1')
INDEX_ROOT=pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-sgdp-autosomal-index-header-v1')
MAX_INPUT=512*1024*1024;MAX_OUTPUT=256*1024*1024
ARRAY_SPEC={'dosage':((23770,278),'uint8'),'GP':((23770,278,3),'float32'),'PL':((23770,278,3),'int32'),'AD':((23770,278,2),'int32'),'GP-mask':((23770,278,3),'uint8'),'PL-mask':((23770,278,3),'uint8'),'AD-mask':((23770,278,2),'uint8')}

def validate_targets(targets,chrom=None):
 if not isinstance(targets,list) or not targets:raise ValueError('Literal nonempty target list required')
 rows=set();positions=set()
 for item in targets:
  if not isinstance(item,dict) or type(item.get('row'))is not int or not 0<=item['row']<23770 or not isinstance(item.get('marker'),str):raise ValueError('Typed fixed target row/marker required')
  match=re.fullmatch(r'([1-9]|1[0-9]|2[0-2]):([1-9][0-9]*):([ACGT]+):([ACGT]+)',item['marker'])
  if not match or chrom is not None and match[1]!=chrom or item['row'] in rows:raise ValueError('Target chromosome/identity/duplicate mismatch')
  position=(match[1],int(match[2]))
  if position in positions:raise ValueError('Multiple targets at one position require explicit handling, not dictionary overwrite')
  rows.add(item['row']);positions.add(position)
 return {item['row']:item['marker'] for item in targets}

def sha(path):
 with open(path,'rb') as source:return hashlib.file_digest(source,'sha256').hexdigest()

def exact_pilot_targets(plan,sites):
 if plan.get('schema')!='biolens-sgdp-predeclared-overlap-plan/1' or len(sites)!=23770 or len(set(sites))!=23770:raise ValueError('Exact fixed marker/pilot schema required')
 rows=[index for index,site in enumerate(sites) if site.split(':')[0]=='21']
 targets=plan.get('targets')
 if len(rows)!=314 or not isinstance(targets,list) or len(targets)!=20:raise ValueError('Exact20 chr21 ranks required')
 expected=[rows[(index*(len(rows)-1)+9)//19] for index in range(20)]
 if [target.get('originalRow') for target in targets]!=expected or [target.get('marker') for target in targets]!=[sites[index] for index in expected]:raise ValueError('Pilot sampling changed/replaced/reordered')
 return [{'row':index,'marker':sites[index]} for index in expected]

class RangeSource:
 """Read immutable receipt-backed byte offsets. Never concatenate a sparse gap."""
 def __init__(self,receipts,roots=(SOURCE_ROOT,PRIOR_ROOT),budget=MAX_INPUT):
  self.roots=tuple(path.resolve() for path in roots);self.receipts={};self.cache=collections.OrderedDict();self.bytes=0;self.budget=budget;self.used={};self.interval_keys=set()
  for entry in receipts:
   chrom,start,end=entry['key'].split(':');start,end=int(start),int(end)
   if chrom not in tuple(map(str,range(1,23))) or not 0<=start<=end or end-start+1>1048576 or entry.get('bytes')!=end-start+1 or not re.fullmatch('[a-f0-9]{64}',entry.get('sha256','')) or entry.get('url')!='https://sharehost.hms.harvard.edu/genetics/reich_lab/sgdp/phased_data2021/chr.sgdp.pub.'+chrom+'.bcf' or not entry.get('etag'):raise ValueError('Original source receipt bounds/identity')
   parent=pathlib.Path(entry.get('externalDirectory',str(roots[0]))).resolve();file=entry['file']
   if parent not in self.roots or pathlib.Path(file).name!=file or '\\' in file or ':' in file:raise ValueError('Source receipt path escaped owner')
   path=(parent/file).resolve()
   if path.parent!=parent:raise ValueError('Source file escaped authorized root')
   item={**entry,'chrom':chrom,'start':start,'end':end,'path':path}
   if entry['key'] in self.receipts and self.receipts[entry['key']]!=item:raise ValueError('Conflicting source receipt')
   self.receipts[entry['key']]=item
 def payload(self,item):
  key=item['key']
  self.interval_keys.add(key)
  if key in self.cache:self.cache.move_to_end(key);return self.cache[key]
  with open(item['path'],'rb') as source:raw=source.read(1048577)
  self.bytes+=len(raw)
  if self.bytes>self.budget or len(raw)!=item['bytes'] or native.digest(raw)!=item['sha256']:raise ValueError('Selected original source hash/byte budget failure')
  self.cache[key]=raw;self.used[key]={field:item[field] for field in ('key','file','bytes','sha256','url','etag')}
  while len(self.cache)>8:self.cache.popitem(last=False)
  return raw
 def read(self,chrom,start,end):
  if type(start)is not int or type(end)is not int or not 0<=start<=end or end-start+1>1048576:raise ValueError('Requested cached range bound')
  matches=sorted((item for item in self.receipts.values() if item['chrom']==chrom and item['end']>=start and item['start']<=end),key=lambda item:item['start']);output=bytearray();cursor=start
  for item in matches:
   raw=self.payload(item)
   if item['start']>cursor:raise ValueError('Missing original sparse range; no gap filling')
   overlap_start=max(start,item['start']);overlap_end=min(cursor-1,end,item['end'])
   if overlap_end>=overlap_start and output[overlap_start-start:overlap_end-start+1]!=raw[overlap_start-item['start']:overlap_end-item['start']+1]:raise ValueError('Conflicting overlapping original bytes')
   if item['end']>=cursor:
    finish=min(end,item['end']);output.extend(raw[cursor-item['start']:finish-item['start']+1]);cursor=finish+1
  if cursor!=end+1:raise ValueError('Missing original sparse range; no gap filling')
  return bytes(output)
 def covered_end(self,chrom,start,desired):
  cursor=start
  for item in sorted((item for item in self.receipts.values() if item['chrom']==chrom and item['end']>=start),key=lambda item:item['start']):
   if item['start']>cursor:break
   cursor=max(cursor,item['end']+1)
   if cursor>desired:return desired
  if cursor==start:raise ValueError('Missing original chunk beginning')
  return cursor-1

def shared_identity(shared,sample_count):
 reader=bcf.Reader(shared);rid,position,length=reader.unpack('<iii');reader.take(4);_infos,alleles,packed=reader.unpack('<HHI')
 if rid!=0 or position<0 or length<=0 or packed&0xffffff!=sample_count or not 1<=alleles<=100:raise ValueError('Original opaque identity/sample dimensions')
 record_id=reader.typed();bases=[reader.typed() for _ in range(alleles)]
 if not all(isinstance(base,str) and base for base in bases):raise ValueError('Literal original allele identity required')
 return position+1,bases,record_id

def select_opaque(payloads,skip,chrom,targets,sample_count=278):
 if not isinstance(chrom,str) or chrom not in tuple(map(str,range(1,23))):raise ValueError('Literal autosomal chromosome required')
 validate_targets(targets,chrom)
 lookup={int(item['marker'].split(':')[1]):item for item in targets};outcomes={item['row']:{'row':item['row'],'marker':item['marker'],'status':'unresolved','observedAlleles':[]} for item in targets};selected=[];last=-1
 for shared,individual in stream.records(payloads,skip=skip):
  position,alleles,identifier=shared_identity(shared,sample_count)
  if position<last:raise ValueError('Original interval nonmonotone')
  last=position;target=lookup.get(position)
  if not target:continue
  state=outcomes[target['row']];state['observedAlleles'].append(alleles)
  if alleles!=target['marker'].split(':')[2:]:
   if state['status']!='selected':state['status']='allele-mismatch'
   continue
  if state['status']=='selected':raise ValueError('Duplicate exact original target; no arbitrary choice')
  raw=struct.pack('<II',len(shared),len(individual))+shared+individual
  state.update({'status':'selected','recordSha256':native.digest(raw),'recordId':identifier});selected.append({'row':target['row'],'marker':target['marker'],'raw':raw,'shared':shared,'individual':individual})
 for state in outcomes.values():
  if state['status']=='unresolved' and last>int(state['marker'].split(':')[1]):state['status']='absent-by-dependent-cursor'
 return selected,list(outcomes.values())

def original_gt_words(header,shared,individual,sample_count):
 text=header[9:-1].decode('utf8');definitions=[line for line in text.splitlines() if line.startswith('##FORMAT=<') and re.search(r'(?:<|,)ID=GT(?:,|>)',line)]
 if len(definitions)!=1:raise ValueError('Unique literal GT header definition required')
 identifiers=re.findall(r'(?:<|,)IDX=(\d+)(?:,|>)',definitions[0])
 if len(identifiers)!=1:raise ValueError('Explicit original GT dictionary index required')
 index=int(identifiers[0]);formats=struct.unpack_from('<I',shared,20)[0]>>24;reader=bcf.Reader(individual);result=None
 for _ in range(formats):
  key=bcf.scalar(reader.typed());width,kind=reader.descriptor()
  if key!=index:
   # Each field contains separate sample vectors. END in sample0 is not the
   # end of the complete FORMAT buffer; skip literal bytes, never flatten it.
   reader.take(width*sample_count*{0:0,1:1,2:2,3:4,5:4,7:1}[kind]);continue
  if result is not None or kind not in (1,2,3) or width<1 or width>100:raise ValueError('Original raw GT type/duplicate/shape')
  size={1:1,2:2,3:4}[kind];minimum=-(1<<(size*8-1));words=struct.unpack('<'+{1:'b',2:'h',3:'i'}[kind]*(width*sample_count),reader.take(width*sample_count*size));result=[]
  for sample in range(sample_count):result.append([native.INT_MISSING if word==minimum else native.INT_END if word==minimum+1 else word for word in words[sample*width:(sample+1)*width]])
 if reader.pos!=len(individual) or result is None:raise ValueError('Original GT unavailable/trailing payload')
 version=[line.split('=',1)[1] for line in text.splitlines() if line.startswith('##fileformat=')]
 if len(version)!=1:raise ValueError('Original VCF version required')
 return result,version[0]

def field_discrepancies(tag,decoded,values,masks,samples):
 expected={'GP':3,'PL':3,'AD':2}[tag];counts=collections.Counter();examples=[]
 if len(values)!=samples or len(masks)!=samples:raise ValueError('Exact compared sample dimensions required')
 for sample in range(samples):
  if len(values[sample])!=expected or len(masks[sample])!=expected:raise ValueError('Exact compared field width required')
  if decoded['status']=='returned':row=decoded['samples'][sample]
  elif decoded['status']=='record-absent':row={'mask':[3]*expected,'values':[None]*expected,'bits':[None]*expected}
  else:raise ValueError('Native unsupported field cannot become absence: '+decoded['status'])
  for column in range(expected):
   actual_mask=row['mask'][column];mask_value=masks[sample][column]
   if isinstance(mask_value,bool) or not isinstance(mask_value,numbers.Integral):raise ValueError('Literal integer mask required')
   expected_mask=int(mask_value)
   if expected_mask not in range(5):raise ValueError('Original derived mask contract')
   problem=None
   if actual_mask!=expected_mask:problem='mask'
   elif actual_mask==0:
    value=values[sample][column]
    if tag=='GP':
     if isinstance(value,bool) or not isinstance(value,numbers.Real) or not math.isfinite(value):raise ValueError('Finite literal GP float required')
     bits=struct.unpack('<I',struct.pack('<f',float(value)))[0]
     if bits!=row['bits'][column]:problem='float32-bits'
    else:
     if isinstance(value,bool) or not isinstance(value,numbers.Integral):raise ValueError('Literal PL/AD integer required')
     if int(value)!=row['values'][column]:problem='integer-value'
   counts['comparedCells']+=1
   if problem:
    counts[problem]+=1
    if len(examples)<20:examples.append({'sample':sample,'column':column,'kind':problem,'nativeMask':actual_mask,'derivedMask':expected_mask})
 return dict(counts),examples

def compare_selected(record,decoded,header,arrays,samples=278):
 chrom,position,ref,alt=record['marker'].split(':');identity=decoded['identityColumns']
 if identity[0]!=chrom or identity[1]!=position or identity[3]!=ref or identity[4]!=alt:raise ValueError('Native target allele/coordinate identity mismatch')
 original,version=original_gt_words(header,record['shared'],record['individual'],samples);gt=decoded['fields']['GT']
 if gt['status']!='returned':raise ValueError('Native GT unsupported/absent; no reference dosage inference')
 result={'row':record['row'],'marker':record['marker'],'fields':{},'GTcomparison':dict.fromkeys(('exactCount','documentedFirstPhaseNormalizationCount','mismatchCount','dosageMismatchCount'),0),'GTdifferences':[],'originalGTSemanticWordsSha256':native.digest(json.dumps(original,separators=(',',':')).encode()),'nativeGTWordsSha256':native.digest(json.dumps([sample['nativeWords'] for sample in gt['samples']],separators=(',',':')).encode()),'nativeFieldRawSha256':{field:entry.get('rawSha256') for field,entry in decoded['fields'].items()}}
 for sample in range(samples):
  comparison=native.compare_original_native_gt(original[sample],gt['samples'][sample]['nativeWords'],version)
  key={'exact':'exactCount','documented-first-phase-normalization':'documentedFirstPhaseNormalizationCount','mismatch':'mismatchCount'}[comparison['status']];result['GTcomparison'][key]+=1
  if key!='exactCount' and len(result['GTdifferences'])<20:result['GTdifferences'].append({'sample':sample,**comparison})
  value=gt['samples'][sample]['dosage'];expected=int(arrays['dosage'][record['row']][sample])
  if expected!= (3 if value is None else value):result['GTcomparison']['dosageMismatchCount']+=1
 for field in ('GP','PL','AD'):
  counts,examples=field_discrepancies(field,decoded['fields'][field],arrays[field][record['row']],arrays[field+'-mask'][record['row']],samples);result['fields'][field]={'counts':counts,'examples':examples}
 return result

def semantic_report(stage,planned,outcomes,comparisons,sample_names,pins):
 if stage not in ('pilot20','full23770') or not isinstance(sample_names,list) or len(sample_names)!=278 or any(not isinstance(name,str) or not name or len(name)>200 for name in sample_names) or len(set(sample_names))!=278 or len(planned)!=(20 if stage=='pilot20' else 23770):raise ValueError('Exact stage/target/sample scope required')
 planned_join=validate_targets(planned)
 if len(outcomes)!=len(planned) or {item['row'] for item in outcomes}!={item['row'] for item in planned} or len({item['row'] for item in comparisons})!=len(comparisons):raise ValueError('Missing/duplicate target report rows')
 for item in outcomes:
  if type(item.get('row'))is not int or item.get('marker')!=planned_join[item['row']] or item.get('status') not in ('selected','allele-mismatch','absent-by-dependent-cursor','unresolved'):raise ValueError('Exact planned row-to-marker/outcome join required')
 status=collections.Counter(item['status'] for item in outcomes);gt=collections.Counter();fields={field:collections.Counter() for field in ('GP','PL','AD')}
 for result in comparisons:
  counts=result['GTcomparison'];keys={'exactCount','documentedFirstPhaseNormalizationCount','mismatchCount','dosageMismatchCount'}
  if not isinstance(counts,dict) or set(counts)!=keys or any(type(value)is not int or not 0<=value<=278 for value in counts.values()):raise ValueError('Literal nonnegative bounded GT counts required')
  if set(result['fields'])!={'GP','PL','AD'}:raise ValueError('Exact compared field keys required')
  for field,width in (('GP',3),('PL',3),('AD',2)):
   counts=result['fields'][field]['counts'];allowed={'comparedCells','mask','float32-bits' if field=='GP' else 'integer-value'}
   if not isinstance(counts,dict) or 'comparedCells' not in counts or set(counts)-allowed or any(type(value)is not int or not 0<=value<=278*width for value in counts.values()) or sum(value for key,value in counts.items() if key!='comparedCells')>counts['comparedCells']:raise ValueError('Literal nonnegative bounded field counts/keys required')
  gt.update(result['GTcomparison'])
  for field in fields:fields[field].update(result['fields'][field]['counts'])
 errors=gt['mismatchCount']+gt['dosageMismatchCount']+sum(sum(value for key,value in count.items() if key!='comparedCells') for count in fields.values())
 resolved=not any(item['status'] not in ('selected','absent-by-dependent-cursor') for item in outcomes)
 selected={item['row']:item for item in outcomes if item['status']=='selected'}
 if {item['row'] for item in comparisons}!=set(selected):raise ValueError('Every selected target requires exactly one native comparison')
 for result in comparisons:
  if result['marker']!=selected[result['row']]['marker'] or sum(result['GTcomparison'].get(key,0) for key in ('exactCount','documentedFirstPhaseNormalizationCount','mismatchCount'))!=278:raise ValueError('Native target identity/GT sample accounting incomplete')
  for field,width in (('GP',3),('PL',3),('AD',2)):
   if result['fields'][field]['counts'].get('comparedCells')!=278*width:raise ValueError('Native field sample/cell accounting incomplete')
 complete=resolved and len(comparisons)>0 and len(comparisons)==status['selected'] and not errors
 return {'schema':'biolens-sgdp-independent-semantics/1','stage':stage,'status':'passed' if complete else 'rejected','completeIndependentSemanticComparison':stage=='full23770' and complete,'allTargetCount':23770,'allPublicSampleCount':278,'plannedTargetCount':len(planned),'decodedPresentTargetCount':len(comparisons),'sampleOrder':sample_names,'sampleOrderSha256':native.digest('\n'.join(sample_names).encode()),'scope':'opaque-record-genotype-semantics','independentRecordSelection':False,'independentAbsenceCensus':False,'statusCounts':dict(status),'GTcomparison':dict(gt),'fieldMismatchCounts':{field:dict(count) for field,count in fields.items()},'targetOutcomes':outcomes,'comparisons':comparisons,'sourcePins':pins,'derivedArraySha256':pins['derivedArraySha256'],'markerOrderSha256':pins['markerOrderSha256'],'publicAuthoritySha256':pins['publicAuthoritySha256'],'scientificallyValidatedReference':False,'ancestryModelValidated':False,'finalTestEvaluated':False}

def pinned_read(path,digest,maximum):
 if not re.fullmatch('[a-f0-9]{64}',digest):raise ValueError('Exact source SHA required')
 with open(path,'rb') as source:raw=source.read(maximum+1)
 if len(raw)>maximum or native.digest(raw)!=digest:raise ValueError('Pinned source metadata changed/oversized')
 return raw

def merged_chunks(chunks):
 result=[]
 for begin,end in sorted(set(chunks)):
  if type(begin)is not int or type(end)is not int or not 0<=begin<end:raise ValueError('Original virtual chunk bounds')
  if result and begin>>16<=result[-1][1]>>16:result[-1]=(result[-1][0],max(end,result[-1][1]))
  else:result.append((begin,end))
 return result

def interval_receipt(identifier,chrom,begin,end,physical_start,physical_end,affected_rows,keys):
 if type(identifier)is not int or identifier<0 or chrom not in tuple(map(str,range(1,23))) or any(type(value)is not int for value in (begin,end,physical_start,physical_end)) or not 0<=begin<end<1<<64 or physical_start!=begin>>16 or not end>>16<=physical_end<=(end>>16)+65535:raise ValueError('Exact virtual/physical interval proof required')
 if not isinstance(affected_rows,list) or len(set(affected_rows))!=len(affected_rows) or any(type(row)is not int or not 0<=row<23770 for row in affected_rows):raise ValueError('Exact affected target rows required')
 if not isinstance(keys,(set,list)) or any(not isinstance(key,str) or not re.fullmatch(re.escape(chrom)+r':\d+:\d+',key) for key in keys):raise ValueError('Exact used source receipt keys required')
 return {'id':identifier,'chromosome':chrom,'virtualBegin':begin,'virtualEnd':end,'firstFrameSkip':begin&65535,'physicalStart':physical_start,'physicalEndInclusive':physical_end,'affectedTargetRows':affected_rows,'usedReceiptKeys':sorted(set(keys)),'framingScope':'Original producer-compatible BGZF/record framing and cursor, NOT independent selection/census'}

def _run_pilot(pins_path):
 """Explicit offline public-data run; root LIVE pilot GO is required separately."""
 if DESTINATION.exists() or not DESTINATION.parent.is_dir():raise ValueError('Exact new pilot destination required')
 if pins_path.resolve().parent!=HERE.resolve() or pins_path.name!='sgdp-semantic-source-pins-v1.json':raise ValueError('Reviewed fixed source-pins artifact required')
 pins=json.loads(pins_path.read_bytes())
 if pins.get('schema')!='biolens-sgdp-semantic-source-pins/1' or set(pins.get('derivedArraySha256',{}))!=set(ARRAY_SPEC):raise ValueError('Exact source array pin contract')
 # BEFORE DLL load or data decode, require previously approved native fixture3 proof.
 fixture=pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-independent-fixture-v3/native-fixture-report.json')
 proof=json.loads(pinned_read(fixture,'0bd7e4400300b0ebcb91c626e395f23e9a6ae057d56fc25832620869799737d2',1_000_000))
 if proof.get('status')!='passed' or proof.get('records')!=4 or proof.get('requiredSymbolsBound') is not True:raise ValueError('Native fixture3 proof unavailable')
 authority=json.loads(pinned_read(HERE/'sgdp-public-header-authority-v2.json',pins['publicAuthoritySha256'],1_000_000));samples=[item['headerSample'] for item in authority['samples']]
 if len(samples)!=278 or len(set(samples))!=278 or any(item.get('permission')!='FullyPublic/X' for item in authority['samples']):raise ValueError('Exact public sample authority required')
 sites_raw=pinned_read(HERE/'../ancestry-reference/runtime-bundle/GRCH37.sites',pins['markerOrderSha256'],1_000_000);sites=sites_raw.decode().splitlines()
 plan_raw=pinned_read(HERE/'sgdp-coverage20-plan-v1.json',pins['pilotPlanSha256'],1_000_000);plan=json.loads(plan_raw);targets=exact_pilot_targets(plan,sites)
 if plan.get('sitesSha256')!=pins['markerOrderSha256']:raise ValueError('Predeclared marker order disagrees')
 raw_journal=pinned_read(SOURCE_ROOT/'journal.jsonl',pins['sourceJournalSha256'],50_000_000);events=[json.loads(line) for line in raw_journal.splitlines()]
 if not events or events[0].get('kind')!='header' or events[-1].get('kind')!='footer' or events[-1].get('state')!='complete-fixed-extraction' or events[0].get('publicAuthoritySha256')!=pins['publicAuthoritySha256'] or events[0].get('sitesSha256')!=pins['markerOrderSha256']:raise ValueError('Complete source journal scope/identity required')
 report_name=pins['extractionReportFile']
 if not re.fullmatch(r'report-attempt-\d+\.json',report_name):raise ValueError('Exact producer report path required')
 producer=json.loads(pinned_read(SOURCE_ROOT/report_name,pins['extractionReportSha256'],8_000_000))
 if producer.get('sampleOrder')!=samples or producer.get('arraySha256')!=pins['derivedArraySha256']:raise ValueError('Source derived-array/sample identity disagreement')
 for filename,digest in events[0]['dependencySha256'].items():
  if pathlib.Path(filename).name!=filename or sha(HERE/filename)!=digest:raise ValueError('Producer selector dependency changed')
 if sha(HERE/'extract-sgdp-sites.py')!=events[0]['extractorSha256']:raise ValueError('Producer source changed')
 for field,digest in pins['derivedArraySha256'].items():
  if sha(SOURCE_ROOT/(field+'.npy'))!=digest:raise ValueError('Derived array bytes changed')
 import numpy as np # Runtime only; importing/authoring this module never loads array data.
 arrays={field:np.load(SOURCE_ROOT/(field+'.npy'),mmap_mode='r',allow_pickle=False) for field in ARRAY_SPEC}
 if any(array.shape!=ARRAY_SPEC[field][0] or str(array.dtype)!=ARRAY_SPEC[field][1] for field,array in arrays.items()):raise ValueError('Exact array shape/dtype contract')
 csi_raw=pinned_read(INDEX_ROOT/'chr21.bcf.csi',pins['chr21CsiSha256'],4_000_000);csi=bcf.bgzf_prefix(csi_raw)
 header_raw=pinned_read(INDEX_ROOT/'chr21-header-0.bin',pins['chr21HeaderRangeSha256'],65536);decoded_header=bcf.bgzf_prefix(header_raw);hlen=9+struct.unpack_from('<I',decoded_header,5)[0];header=decoded_header[:hlen]
 if native.header_samples(header)!=samples:raise ValueError('Literal original/native sample order mismatch')
 source=RangeSource([event for event in events if event.get('kind')=='range-complete'])
 chunks=[]
 for target in targets:
  pairs,_=bcf.point_chunks(csi,int(target['marker'].split(':')[1]));chunks.extend(pairs)
 DESTINATION.mkdir();start=time.monotonic();deadline=start+300;observations={target['row']:{**target,'status':'unresolved','observedAlleles':[]} for target in targets};selected={};result=None;shards=[];comparisons=[];written=0;intervals=[]
 try:
  for begin,end in merged_chunks(chunks):
   if time.monotonic()>deadline:raise TimeoutError('Pilot hard resource deadline')
   lower,chunk_end=begin>>16,end>>16
   upper=source.covered_end('21',lower,chunk_end+65535)
   if upper<chunk_end:raise ValueError('Missing original virtual chunk ending')
   affected=[target for target in targets if any(lower<=a>>16<=chunk_end for a,b in bcf.point_chunks(csi,int(target['marker'].split(':')[1]))[0])]
   source.interval_keys.clear()
   def payloads():
    for offset in range(lower,upper+1,1048576):yield source.read('21',offset,min(upper,offset+1048575))
   records,outcomes=select_opaque(payloads(),begin&65535,'21',affected)
   interval_id=len(intervals);intervals.append(interval_receipt(interval_id,'21',begin,end,lower,upper,[target['row'] for target in affected],source.interval_keys))
   for record in records:
    old=selected.get(record['row'])
    if old and old['raw']!=record['raw']:raise ValueError('Conflicting target across selected original intervals')
    record['selectionIntervalIds']=(old.get('selectionIntervalIds',[]) if old else [])+[interval_id]
    selected[record['row']]=record
   for item in outcomes:
    prior=observations[item['row']]
    if prior['status']=='selected' and item['status']!='selected':continue
    observations[item['row']]=item
  ordered=[selected[target['row']] for target in targets if target['row'] in selected]
  with native.NativeDecoder() as decoder:
   for offset in range(0,len(ordered),16):
    if time.monotonic()>deadline:raise TimeoutError('Pilot hard resource deadline')
    batch=ordered[offset:offset+16];compressed,receipt=native.reblock_opaque(header,[record['raw'] for record in batch]);path=DESTINATION/f'shard-{offset//16:02d}.bcf';written+=len(compressed)
    if written>MAX_OUTPUT:raise ValueError('Pilot evidence disk bound')
    with open(path,'xb') as output:output.write(compressed)
    receipt['path']=str(path.resolve());receipt['targetRows']=[record['row'] for record in batch];receipt['markers']=[record['marker'] for record in batch];receipt['sourceRangeReceipts']=list(source.used.values());receipt['selectionIntervals']=[intervals[index] for index in sorted({index for record in batch for index in record['selectionIntervalIds']})];receipt['recordSelectionIntervalIds']=[record['selectionIntervalIds'] for record in batch];shards.append(receipt)
    decoded=decoder.read_shard(path,receipt)
    for record,row in zip(batch,decoded):comparisons.append(compare_selected(record,row,header,arrays))
  for target in targets:
   if target['row'] in selected:continue
   row=target['row']
   if np.any(arrays['dosage'][row]!=3) or any(np.any(arrays[field+'-mask'][row]!=3) for field in ('GP','PL','AD')):raise ValueError('Unselected/absent original target has fabricated derived call')
  result=semantic_report('pilot20',targets,list(observations.values()),comparisons,samples,pins)
 except Exception as error:
  result={'schema':'biolens-sgdp-independent-semantics/1','stage':'pilot20','status':'rejected','completeIndependentSemanticComparison':False,'error':repr(error),'traceback':traceback.format_exc()[-20000:],'targetOutcomes':list(observations.values()),'comparisons':comparisons,'sourcePins':pins,'scope':'opaque-record-genotype-semantics','independentRecordSelection':False,'independentAbsenceCensus':False}
 finally:
  result.update({'producerSourceSha256':sha(pathlib.Path(__file__)),'decoderSourceSha256':sha(HERE/'independent-bcf-semantics.py'),'nativeAcquisitionReportSha256':native.REPORT_SHA,'nativeDLLSha256':native.DLL_SHA,'sourceRangeReceipts':list(source.used.values()),'selectionIntervals':intervals,'sourceBytesRead':source.bytes,'newHttpRequests':0,'shards':shards,'elapsedSeconds':time.monotonic()-start,'limits':{'selectedInputBytes':MAX_INPUT,'newOutputBytes':MAX_OUTPUT,'seconds':300}})
  text=json.dumps(result,indent=2,allow_nan=False).encode()
  if written+len(text)>MAX_OUTPUT:raise ValueError('Pilot total evidence output bound')
  with open(DESTINATION/'semantic-report.json','xb') as output:output.write(text)
 print(json.dumps({key:value for key,value in result.items() if key not in ('comparisons','shards','sourceRangeReceipts','sampleOrder','targetOutcomes')},indent=2))
 return 0 if result['status']=='passed' else 1

def save_prelaunch_rejection(error,pins_path):
 report={'schema':'biolens-sgdp-independent-semantics-prelaunch/1','stage':'pilot20-prelaunch','status':'rejected','completeIndependentSemanticComparison':False,'scientificDecodeStarted':'unknown' if DESTINATION.exists() else False,'error':repr(error)[:20000],'traceback':traceback.format_exc()[-20000:],'requestedPinsPath':str(pins_path),'newHttpRequests':0,'producerSourceSha256':sha(pathlib.Path(__file__))}
 if PRELAUNCH_ROOT.exists() or not PRELAUNCH_ROOT.parent.is_dir():raise ValueError('Prelaunch receipt destination exists/unavailable; never overwrite')
 PRELAUNCH_ROOT.mkdir()
 with open(PRELAUNCH_ROOT/'prelaunch-rejection.json','x') as output:json.dump(report,output,indent=2,allow_nan=False)
 print(json.dumps(report));return report

def run_pilot(pins_path):
 try:return _run_pilot(pins_path)
 except Exception as error:save_prelaunch_rejection(error,pins_path);return 1

if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--pins',type=pathlib.Path,required=True);parser.add_argument('--run-exact20',action='store_true',required=True);parser.add_argument('--child',action='store_true');args=parser.parse_args()
 if args.child:raise SystemExit(run_pilot(args.pins))
 if DESTINATION.exists():raise ValueError('Exact NEW pilot destination required; no retry')
 env=dict(os.environ)
 for name in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS'):env[name]='1'
 try:result=subprocess.run([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'--child','--run-exact20','--pins',str(args.pins)],env=env,timeout=300)
 except subprocess.TimeoutExpired:
  report={'schema':'biolens-sgdp-independent-semantics/1','stage':'pilot20','status':'rejected-hard-300s-deadline','completeIndependentSemanticComparison':False,'scope':'Opaque public-record semantics only; partial files retained; no retry.'}
  if DESTINATION.is_dir():
   with open(DESTINATION/'external-deadline-report.json','x') as output:json.dump(report,output,indent=2)
  else:save_prelaunch_rejection(TimeoutError('Hard300s prelaunch deadline'),args.pins)
  print(json.dumps(report));raise
 raise SystemExit(result.returncode)
