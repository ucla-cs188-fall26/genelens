import copy
import hashlib
import importlib.util
import json
import pathlib
import tempfile
import unittest
import struct

spec=importlib.util.spec_from_file_location('verifier',pathlib.Path(__file__).with_name('verify-full-semantics.py'))
verifier=importlib.util.module_from_spec(spec); spec.loader.exec_module(verifier)
H='a'*64

class ArtifactTests(unittest.TestCase):
    def fixture(self,root):
        markers=[f'1:{i+1}:A:G' for i in range(23770)]; samples=[f'PUBLIC{i}' for i in range(278)]
        missing={'dosageUnknown':278,'GPfieldAbsentCells':834,'PLfieldAbsentCells':834,'ADfieldAbsentCells':556}
        gt={'exactCount':278,'documentedFirstPhaseNormalizationCount':0,'mismatchCount':0,'dosageMismatchCount':0}
        fields={tag:{'comparedCells':278*width} for tag,width in [('GP',3),('PL',3),('AD',2)]}
        rows={
          'sourceReceipts':[{'key':'1:0:100','bytes':101,'sha256':H,'url':'https://fixed/source','etag':'pinned'}],
          'intervals':[{'id':0,'chromosome':'1','virtualBegin':1,'virtualEnd':2,'firstFrameSkip':1,
                        'physicalStart':0,'physicalEndInclusive':100,'affectedTargetRows':list(range(23770)),'usedReceiptKeys':['1:0:100']}],
          'shards':[{'targetRows':[0],'markers':[markers[0]],'recordSha256':[H],
                     'recordSelectionIntervalIds':[[0]],'usedReceiptKeys':['1:0:100'],'records':1,'samples':278}],
          'comparisons':[{'row':0,'marker':markers[0],'GTcomparison':gt,'fields':{tag:{'counts':value} for tag,value in fields.items()},
                          'originalGTSemanticWordsSha256':H,'nativeGTWordsSha256':H,
                          'nativeFieldRawSha256':{tag:H for tag in ('GP','PL','AD')}}],
          'outcomes':[{'row':i,'marker':marker,'status':'selected' if i==0 else 'absent-by-dependent-cursor',
                       **({'recordSha256':H} if i==0 else {'derivedMissingCounts':missing})} for i,marker in enumerate(markers)]}
        source_spec=importlib.util.spec_from_file_location('opaque',pathlib.Path(__file__).with_name('independent-bcf-semantics.py'))
        opaque=importlib.util.module_from_spec(source_spec); source_spec.loader.exec_module(opaque)
        text=('##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t'+'\t'.join(samples)+'\n').encode()+b'\0'
        header=b'BCF\x02\x02'+struct.pack('<I',len(text))+text
        record=bytearray(32); struct.pack_into('<II',record,0,24,0); struct.pack_into('<I',record,28,278)
        payload,receipt=opaque.reblock_opaque(header,[bytes(record)])
        shard_path=root/'shard-00000.bcf'; shard_path.write_bytes(payload)
        rows['shards'][0].update(receipt,path=str(shard_path.resolve()))
        rows['outcomes'][0]['recordSha256']=receipt['recordSha256'][0]
        arrays={key:H for key in verifier.ARRAYS}; pins={'derivedArraySha256':arrays,'markerOrderSha256':H,'publicAuthoritySha256':H}
        producer={key:H for key in ('producerSourceSha256','pilotDependencySha256','decoderSourceSha256','nativeAcquisitionReportSha256','nativeDLLSha256')}
        report={'schema':'biolens-sgdp-independent-semantics/1','stage':'full23770','status':'passed','completeIndependentSemanticComparison':True,
                'allTargetCount':23770,'plannedTargetCount':23770,'completedTargetCount':23770,'allPublicSampleCount':278,
                'sampleOrder':samples,'sampleOrderSha256':hashlib.sha256('\n'.join(samples).encode()).hexdigest(),
                'scope':'opaque-record-genotype-semantics','independentRecordSelection':False,'independentAbsenceCensus':False,
                'sourcePins':pins,**pins,**producer,'artifacts':{},'statusCounts':{'selected':1,'absent-by-dependent-cursor':23769},
                'decodedPresentTargetCount':1,'GTcomparison':gt,'fieldMismatchCounts':fields}
        report.update(scientificallyValidatedReference=False,ancestryModelValidated=False,finalTestEvaluated=False,newHttpRequests=0,
                      scientificDecodeStarted=True,sourceBytesRead=101,elapsedSeconds=1.0,
                      limits={'selectedInputBytes':10*1024**3,'newOutputBytes':1024**3,'seconds':3600})
        def publish():
            for name,items in rows.items():
                raw=b''.join((json.dumps(row,separators=(',',':'))+'\n').encode() for row in items)
                (root/(name+'.jsonl')).write_bytes(raw)
                report['artifacts'][name]={'file':name+'.jsonl','sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'records':len(items)}
        publish()
        return markers,samples,pins,producer,{'1':{'url':'https://fixed/source','etag':'pinned','bytes':1000}},report,rows,publish
    def test_complete_synthetic_census_and_negative_contracts(self):
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory)
            markers,samples,pins,producer,sources,report,rows,publish=self.fixture(root)
            def check(): return verifier.verify(root,report,markers,samples,pins,producer,sources)
            self.assertFalse(check()['q1Unblocked'])
            for key,value in [('stage','pilot20'),('completedTargetCount',True),('status','rejected')]:
                original=report[key]; report[key]=value
                with self.assertRaises(ValueError): check()
                report[key]=original
            original=rows['outcomes'][1]; rows['outcomes'][1]=copy.deepcopy(rows['outcomes'][0]); publish()
            with self.assertRaises(ValueError): check()
            rows['outcomes'][1]=original; publish()
            rows['comparisons'][0]['nativeFieldRawSha256']['PL']=None; publish()
            with self.assertRaises(ValueError): check()
            rows['comparisons'][0]['nativeFieldRawSha256']['PL']=H; publish()
            rows['comparisons'][0]['GTcomparison']['exactCount']=True; publish()
            with self.assertRaises(ValueError): check()
    def test_artifact_bytes_and_foreign_joins(self):
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory)
            markers,samples,pins,producer,sources,report,rows,publish=self.fixture(root)
            def check(): return verifier.verify(root,report,markers,samples,pins,producer,sources)
            with (root/'shards.jsonl').open('ab') as output: output.write(b'{}\n')
            with self.assertRaises(ValueError): check()
            publish(); rows['shards'][0]['recordSelectionIntervalIds']=[[1]]; publish()
            with self.assertRaises(ValueError): check()
    def test_absent_target_requires_dependent_coverage(self):
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory)
            markers,samples,pins,producer,sources,report,rows,publish=self.fixture(root)
            rows['intervals'][0]['affectedTargetRows']=[0]; publish()
            with self.assertRaises(ValueError): verifier.verify(root,report,markers,samples,pins,producer,sources)
    def test_shard_byte_and_summary_boolean_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory)
            markers,samples,pins,producer,sources,report,rows,publish=self.fixture(root)
            def check(): return verifier.verify(root,report,markers,samples,pins,producer,sources)
            original=report['GTcomparison']['mismatchCount']; report['GTcomparison']['mismatchCount']=False
            with self.assertRaises(ValueError): check()
            report['GTcomparison']['mismatchCount']=original
            path=root/'shard-00000.bcf'; raw=path.read_bytes()
            path.write_bytes(raw[:-1]+bytes([raw[-1]^1]))
            with self.assertRaises(ValueError): check()

if __name__=='__main__': unittest.main()
