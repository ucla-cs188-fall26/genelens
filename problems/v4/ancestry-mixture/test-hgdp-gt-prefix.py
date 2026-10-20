"""Synthetic BGZF/VCF boundaries ONLY. No retained prefix/data acquisition."""
import hashlib
import importlib.util
from pathlib import Path
import struct
import unittest
from unittest.mock import patch
import zlib

spec=importlib.util.spec_from_file_location('hgdp_gt_prefix',Path(__file__).with_name('hgdp-gt-prefix.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)


def block(raw):
 encoder=zlib.compressobj(wbits=-15);compressed=encoder.compress(raw)+encoder.flush()
 size=18+len(compressed)+8
 return b'\x1f\x8b\x08\x04'+b'\0'*4+b'\0\xff\x06\0BC\x02\0'+struct.pack('<H',size-1)+compressed+struct.pack('<II',zlib.crc32(raw),len(raw))


def compress(raw,eof=False):
 return b''.join(block(raw[i:i+32000]) for i in range(0,len(raw),32000))+(m.CODEC.EOF_BLOCK if eof else b'')


def fixture(*,samples=None,formats='GT:DP',gt='0/0:10',alt='G',ref='A',position='100',chrom='chr22',newline=True):
 samples=samples if samples is not None else [f'HGDP{i:05}' for i in range(4151)]
 header=('##fileformat=VCFv4.2\n##reference=GRCh38\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t'+'\t'.join(samples)+'\n').encode()
 calls=[gt]*len(samples)
 row=('\t'.join([chrom,position,'.',ref,alt,'.','PASS','.',formats]+calls)+ ('\n' if newline else '')).encode()
 return header,row


def inspect(raw,requested=None,**options):
 stored=compress(raw)
 return m.inspect_prefix(stored,requested or ['HGDP00000','HGDP00001'],source_assembly='GRCh38',stored_sha256=hashlib.sha256(stored).hexdigest(),**options)


class Tests(unittest.TestCase):
 def test_reuses_actual_codec_and_literal_gt_format_index_with_phasing(self):
  header,row=fixture(formats='DP:GT',gt='10:0|1')
  with patch.object(m.CODEC,'bgzf',wraps=m.CODEC.bgzf) as codec:
   result=inspect(header+row)
  codec.assert_called_once()
  self.assertEqual(result['headerSampleCount'],4151);self.assertEqual(result['recordsParsed'],1)
  self.assertEqual(result['record']['position1'],100)
  self.assertEqual(result['record']['samples']['HGDP00000'],{'sourceSampleId':'HGDP00000','status':'called','GT':'0|1','dosage':1,'phased':True})
  self.assertFalse(result['donorIdentitiesVerified']);self.assertFalse(result['fitApproved']);self.assertFalse(result['scientificAcceptance'])
  self.assertNotIn('mappedPosition',result['record'])

 def test_missing_partial_and_unphased_calls_are_not_reference_imputation(self):
  for gt,status,phase in [('./.:.', 'missing',False),('0/.:10','partial-missing',False),('.|1:10','partial-missing',True),('.', 'missing',None),('1/1:10','called',False)]:
   header,row=fixture(gt=gt);value=inspect(header+row)['record']['samples']['HGDP00000']
   self.assertEqual(value['status'],status);self.assertIs(value['phased'],phase)
   self.assertEqual(value['dosage'],2 if gt=='1/1:10' else None)

 def test_missing_exact_ids_and_explicit_pinned_mapping_never_infer_donors(self):
  header,row=fixture();result=inspect(header+row,['HGDP99999'])
  self.assertEqual(result['missingRequestedIds'],['HGDP99999']);self.assertEqual(result['record']['samples'],{})
  mapping={'HGDP99999':'HGDP00000'};pin=m.digest(m.mapping_bytes(mapping))
  result=inspect(header+row,['HGDP99999'],source_id_map=mapping,mapping_sha256=pin)
  self.assertEqual(result['record']['samples']['HGDP99999']['sourceSampleId'],'HGDP00000')
  for options in ({'source_id_map':mapping},{'source_id_map':mapping,'mapping_sha256':'0'*64},
                  {'source_id_map':{'HGDP00000':'HGDP00000','HGDP00001':'HGDP00000'},'mapping_sha256':pin}):
   with self.assertRaises(ValueError):inspect(header+row,**options)

 def test_header_incomplete_record_incomplete_compressed_tail_and_complete_eof_are_distinct(self):
  header,row=fixture()
  self.assertEqual(inspect(header[:100])['status'],'incomplete-header')
  self.assertEqual(inspect(header+row[:-1])['status'],'incomplete-first-record')
  self.assertEqual(inspect(header)['status'],'incomplete-first-record')
  stored=compress(header)+block(row)[:-3]
  result=m.inspect_prefix(stored,['HGDP00000'],source_assembly='GRCh38',stored_sha256=m.digest(stored))
  self.assertEqual(result['status'],'incomplete-first-record');self.assertGreater(result['blocks']['incompleteTailBytes'],0)
  stored=compress(header,eof=True)
  result=m.inspect_prefix(stored,['HGDP00000'],source_assembly='GRCh38',stored_sha256=m.digest(stored))
  self.assertEqual(result['status'],'no-record-at-complete-eof')
  stored=compress(header+row[:-1],eof=True)
  with self.assertRaisesRegex(ValueError,'unterminated'):m.inspect_prefix(stored,['HGDP00000'],source_assembly='GRCh38',stored_sha256=m.digest(stored))

 def test_multiallelic_and_no_gt_are_explicit_unsupported_not_percentages(self):
  header,row=fixture(alt='G,T',gt='1/2:10');result=inspect(header+row)
  self.assertEqual(result['status'],'unsupported-multiallelic')
  self.assertEqual(result['record']['alternate'],'G,T');self.assertIsNone(result['record']['samples']['HGDP00000']['dosage'])
  header,row=fixture(formats='DP',gt='10');result=inspect(header+row)
  self.assertEqual(result['status'],'unsupported-no-GT');self.assertEqual(result['record']['samples'],{})
  self.assertNotIn('coefficients',result)

 def test_invalid_gt_and_allele_indices_even_in_unrequested_column_rejected(self):
  for gt in ('0','0/1/1','0\\1','01/1','-1/0','2/0','a/0','0//1','0/1:10:extra'):
   header,row=fixture(gt=gt)
   with self.subTest(gt=gt),self.assertRaises(ValueError):inspect(header+row)
  header,row=fixture();fields=row.rstrip(b'\n').split(b'\t');fields[-1]=b'9/0:10'
  with self.assertRaises(ValueError):inspect(header+b'\t'.join(fields)+b'\n')
  header,row=fixture(formats='DP:GT',gt='10')
  with self.assertRaises(ValueError):inspect(header+row)

 def test_row_width_header_duplicates_format_duplicates_literal_coordinates_and_alleles(self):
  header,row=fixture()
  with self.assertRaises(ValueError):inspect(header+row.replace(b'\t0/0:10',b'',1))
  names=[f'HGDP{i:05}' for i in range(4151)];names[-1]=names[0]
  h,r=fixture(samples=names)
  with self.assertRaises(ValueError):inspect(h+r)
  h,r=fixture(samples=names[:-1])
  with self.assertRaises(ValueError):inspect(h+r)
  with self.assertRaises(ValueError):inspect(header+header+row)
  for options in ({'formats':'GT:GT'},{'position':'0'},{'position':'01'},{'chrom':'22'},{'ref':'N'},{'alt':'<DEL>'},{'alt':'G,G'},{'alt':'A'}):
   h,r=fixture(**options)
   with self.subTest(options=options),self.assertRaises(ValueError):inspect(h+r)

 def test_exact_source_pin_assembly_and_byte_bounds_enforced(self):
  h,r=fixture();stored=compress(h+r)
  for options in ({'source_assembly':'GRCh37','stored_sha256':m.digest(stored)},{'source_assembly':'GRCh38','stored_sha256':'0'*64}):
   with self.assertRaises(ValueError):m.inspect_prefix(stored,['HGDP00000'],**options)
  with self.assertRaises(ValueError):m.inspect_prefix(b'x'*(m.MAX_STORED+1),['HGDP00000'],source_assembly='GRCh38',stored_sha256='0'*64)
  with patch.object(m,'MAX_RECORD',100):
   with self.assertRaisesRegex(ValueError,'row byte bound'):inspect(h+r)
  bad=bytearray(stored);bad[-8]^=1
  with self.assertRaisesRegex(ValueError,'CRC32'):m.inspect_prefix(bytes(bad),['HGDP00000'],source_assembly='GRCh38',stored_sha256=m.digest(bytes(bad)))

 def test_first_record_only_does_not_claim_full_prefix_or_tail_validation(self):
  h,r=fixture(gt='1/1:10');result=inspect(h+r+b'not-a-valid-later-record\n')
  self.assertEqual(result['recordsParsed'],1);self.assertEqual(result['recordLimit'],1)
  self.assertIn('remainder is not record-validated',result['scope'])

 def test_reference_header_does_not_certify_caller_declared_assembly(self):
  header,row=fixture()
  for changed in (header.replace(b'##reference=GRCh38\n',b''),header.replace(b'GRCh38',b'GRCh37')):
   result=inspect(changed+row)
   self.assertEqual(result['sourceAssembly'],'GRCh38')
   self.assertIs(result['sourceAssemblyVerified'],False)
   self.assertIs(result['record']['sourceAssemblyVerified'],False)
   self.assertIn('caller-declared',result['sourceAssemblyBasis'])

 def test_id_and_mapping_bounds_precede_canonical_serialization(self):
  header,row=fixture()
  with patch.object(m,'mapping_bytes',side_effect=AssertionError('Serialization reached')):
   for requested,mapping in [(['HGDP'+'1'*1000],None),(['HGDP00000'],{'HGDP00000':'alias'*1000})]:
    with self.assertRaises(ValueError):inspect(header+row,requested,source_id_map=mapping,mapping_sha256='0'*64)
   requested=[f'HGDP{i:05}' for i in range(1000)]
   mapping={name:'a'*240+str(i) for i,name in enumerate(requested)}
   with self.assertRaisesRegex(ValueError,'mapping byte bound'):inspect(header+row,requested,source_id_map=mapping,mapping_sha256='0'*64)


if __name__=='__main__':unittest.main()
