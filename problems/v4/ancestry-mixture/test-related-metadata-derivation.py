"""Generated BGZF/metadata only; no retained dataset reads or acquisitions."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import unittest
from unittest.mock import patch
import zlib

spec=importlib.util.spec_from_file_location('derived_relationship_graph',Path(__file__).with_name('identifier-evidence-graph-v2.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)


def bgzf(body):
    compressor=zlib.compressobj(wbits=-15);compressed=compressor.compress(body)+compressor.flush()
    size=18+len(compressed)+8
    block=b'\x1f\x8b\x08\x04'+b'\x00'*4+b'\x00\xff'+struct.pack('<H',6)+b'BC'+struct.pack('<HH',2,size-1)+compressed+struct.pack('<II',zlib.crc32(body),len(body))
    return block+bytes.fromhex('1f8b08040000000000ff0600424302001b0003000000000000000000')


class RelatedMetadataDerivation(unittest.TestCase):
    def setUp(self):
        # Real source closure loader reads only the four pinned repository helpers.
        self.helper,_=m.load_helper()
        def pair(partner):return {'s':partner,'kin':.1,'ibd0':.6,'ibd1':.42,'ibd2':-.02}
        lines=['s\thgdp_tgp_meta\trelatedness_inference\thigh_quality']
        for identifier,project,population,partners in (
            ('HGDP-A','HGDP','Pima',[pair('TECH-B'),pair('HGDP-C')]),
            ('TECH-B','1000Genomes','GBR',[pair('HGDP-C')]),('HGDP-C','HGDP','Pima',[])):
            meta={'project':project,'population':population,'genetic_region':'AMR',
                  'hgdp_technical_meta':{'source':'generated-only','library_type':'synthetic'}}
            lines.append('\t'.join([identifier,json.dumps(meta),json.dumps({'related':False,'related_samples':partners}),'false']))
        self.plain=('\n'.join(lines)+'\n').encode();self.raw=bgzf(self.plain)
        files=dict(self.helper.FILES);files['metadata']=(Path('GENERATED-NOT-OPENED.bgz'),hashlib.sha256(self.raw).hexdigest())
        self.enter(patch.object(self.helper,'FILES',files))
        self.loader=self.enter(patch.object(m,'load_helper',return_value=(self.helper,0)))
        # The production inflater pins an immutable REAL full table identity.
        # For generated tests ONLY, replace that identity with this fixture's
        # exact size/hash, while exercising the SAME actual bounded BGZF decoder.
        def generated_inflate(raw):
            plain,_=self.helper.I.bgzf(raw,limit=16*1024*1024)
            if len(plain)!=len(self.plain)or hashlib.sha256(plain).digest()!=hashlib.sha256(self.plain).digest():
                raise ValueError('Generated inflated identity mismatch')
            return plain
        self.inflate=self.enter(patch.object(self.helper,'inflate_metadata',side_effect=generated_inflate))
        self.read=self.enter(patch.object(self.helper,'read_inputs',side_effect=AssertionError('No dataset path may be opened')))
        rows=self.helper.parse_metadata(self.plain.decode('utf-8'))
        candidates=[row for row in rows if row['project']=='HGDP']
        # Actual reconciliation intentionally orders inventory by header, not TSV.
        diagnostic=self.helper.reconcile(['TECH-B','HGDP-A'],rows,candidates,[],[],[],expected=(2,2,0,0))
        diagnostic['inputPins']={'metadata':{'bytes':len(self.raw),'sha256':hashlib.sha256(self.raw).hexdigest()}}
        self.result=m.graph(diagnostic)

    def enter(self,context):
        value=context.start();self.addCleanup(context.stop);return value

    def test_actual_parser_reconciliation_and_all_rows_prove_only_local_derivation(self):
        original=copy.deepcopy(self.result)
        result=m.with_verified_related_sample_evidence(self.result,self.raw)
        evidence=result['relationshipEvidence']
        self.assertIs(evidence['source']['parsedRowDerivationIndependentlyVerified'],True)
        self.assertIs(evidence['source']['sourceOriginVerified'],False)
        self.assertEqual(evidence['derivation']['fullRows'],3)
        self.assertEqual(evidence['derivation']['helperClosurePins'],m.CLOSURE_PINS)
        self.assertEqual(evidence['derivation']['inflatedMetadata'],{'bytes':len(self.plain),'sha256':hashlib.sha256(self.plain).hexdigest()})
        self.assertEqual(len(evidence['observations']),3)
        for key in ('relatednessClosureProved','eligibilityGranted','sealApproved','fitApproved'):self.assertIs(evidence[key],False)
        self.assertEqual(self.result,original);self.inflate.assert_called_once_with(self.raw);self.read.assert_not_called()

    def test_missing_extra_and_tampered_metadata_only_rows_reject(self):
        for change in ('missing','extra','background','candidate','metadata_line','false_missing','wrong_partition'):
            result=copy.deepcopy(self.result);diagnostic=result['sourceInventories']
            if change=='missing':diagnostic['metadataOnlyRows']=[]
            elif change=='extra':diagnostic['metadataOnlyRows'].append(copy.deepcopy(diagnostic['metadataOnlyRows'][0]))
            elif change=='background':diagnostic['inventory'][0]['metadata']['technicalMetadata']['source']='altered'
            elif change=='candidate':diagnostic['inventory'][1]['metadata']['relatedSamples'][0]['ibd2']=0
            elif change=='metadata_line':diagnostic['metadataOnlyRows'][0]['metadataLine']=2
            elif change=='false_missing':diagnostic['inventory'][0]['metadata']=None
            else:diagnostic['metadataOnlyRows'].append(diagnostic['inventory'][0].pop('metadata'))
            with self.subTest(change=change),self.assertRaises(ValueError):m.with_verified_related_sample_evidence(result,self.raw)

    def test_exact_types_nested_keys_and_partner_order_are_required(self):
        for change in ('boolean_integer','integer_float','partner_order','missing_field','extra_field'):
            result=copy.deepcopy(self.result);row=result['sourceInventories']['inventory'][1]['metadata']
            if change=='boolean_integer':row['related']=0
            elif change=='integer_float':row['metadataLine']=3.0
            elif change=='partner_order':row['relatedSamples'].reverse()
            elif change=='missing_field':row.pop('technicalMetadata')
            else:row['extra']='unrecorded'
            with self.subTest(change=change),self.assertRaises(ValueError):m.with_verified_related_sample_evidence(result,self.raw)

    def test_source_closure_failure_precedes_interpretation_and_wrong_raw_never_inflates(self):
        self.loader.side_effect=ValueError('Changed pinned parser source')
        with self.assertRaisesRegex(ValueError,'pinned parser'):m.with_verified_related_sample_evidence(self.result,self.raw)
        self.inflate.assert_not_called()
        self.loader.side_effect=None
        for raw in (b'wrong',b'',bytearray(self.raw)):
            with self.assertRaises(ValueError):m.with_verified_related_sample_evidence(self.result,raw)
        self.inflate.assert_not_called();self.read.assert_not_called()

    def test_existing_inflation_and_parse_failures_never_attest(self):
        for failure in ('CRC/EOF failure','Inflated metadata identity changed'):
            self.inflate.side_effect=ValueError(failure)
            with self.assertRaisesRegex(ValueError,failure):m.with_verified_related_sample_evidence(self.result,self.raw)
        self.inflate.side_effect=None;self.inflate.return_value=b'\xff'
        with self.assertRaises(UnicodeDecodeError):m.with_verified_related_sample_evidence(self.result,self.raw)
        self.inflate.return_value=b's\thigh_quality\ninvalid\tfalse\n'
        with self.assertRaises(ValueError):m.with_verified_related_sample_evidence(self.result,self.raw)

    def test_inventory_binding_and_row_numbers_cannot_be_relabelled(self):
        for change in ('source_id','bool_line','line_order'):
            result=copy.deepcopy(self.result);diagnostic=result['sourceInventories']
            if change=='source_id':diagnostic['inventory'][0]['sourceSampleId']='different'
            elif change=='bool_line':diagnostic['inventory'][0]['metadata']['metadataLine']=True
            else:
                left,right=diagnostic['inventory'][0]['metadata'],diagnostic['inventory'][1]['metadata']
                left['metadataLine'],right['metadataLine']=right['metadataLine'],left['metadataLine']
            with self.subTest(change=change),self.assertRaises(ValueError):m.with_verified_related_sample_evidence(result,self.raw)


if __name__=='__main__':unittest.main()
