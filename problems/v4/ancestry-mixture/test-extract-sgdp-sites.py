import importlib.util
import json
import pathlib
import tempfile
import unittest
import numpy as np

spec=importlib.util.spec_from_file_location('extract',pathlib.Path(__file__).with_name('extract-sgdp-sites.py'))
extract=importlib.util.module_from_spec(spec)
spec.loader.exec_module(extract)


class Response:
    def __init__(self,status=206,body=b'1234',etag='pinned',range_header='bytes 0-3/100'):
        self.status,self.body,self.headers=status,body,{'ETag':etag,'Content-Range':range_header}
        self.closed=False
    def getheader(self,key):
        return self.headers.get(key)
    def read(self,limit):
        return self.body[:limit]
    def close(self):
        self.closed=True


class Connection:
    def __init__(self,response):
        self.response,self.requests=response,[]
    def request(self,method,path,headers):
        self.requests.append((method,path,headers))
    def getresponse(self):
        return self.response
    def close(self):
        pass


class ExtractionContracts(unittest.TestCase):
    def test_keepalive_fixed_path_and_no_recreation(self):
        connection=Connection(Response())
        transport=extract.PinnedTransport(connection)
        self.assertEqual(transport.fetch('1',0,3,'pinned',100),b'1234')
        self.assertEqual(transport.fetch('1',0,3,'pinned',100),b'1234')
        self.assertEqual(len(connection.requests),2)
        self.assertEqual(connection.requests[0][1],'/genetics/reich_lab/sgdp/phased_data2021/chr.sgdp.pub.1.bcf')
        self.assertEqual(connection.requests[0][2]['If-Match'],'pinned')

    def test_bad_transport_no_redirect_or_full_fallback(self):
        for response in (Response(status=200),Response(status=302),Response(etag='changed'),Response(range_header='bytes 1-4/100'),Response(body=b'123'),Response(body=b'12345')):
            with self.assertRaises(ValueError):
                extract.PinnedTransport(Connection(response)).fetch('1',0,3,'pinned',100)
            self.assertTrue(response.closed)
        with self.assertRaises(ValueError):
            extract.PinnedTransport(Connection(Response())).fetch('../restricted',0,3,'pinned',100)
        with self.assertRaises(ValueError):
            extract.PinnedTransport(Connection(Response())).fetch('1',0,262144,'pinned',999999)

    def test_masks_and_probabilities_never_become_calls(self):
        values,mask=extract.field_arrays(None,3,'float32')
        self.assertTrue(np.isnan(values).all())
        self.assertTrue((mask==3).all())
        field={'kind':5,'values':[[.2,.3,.5] for _ in range(278)]}
        field['values'][0]=[None]
        field['values'][1]=[.8,.8,.1]
        field['values'][2]=[.1,.2]
        values,mask=extract.field_arrays(field,3,'float32')
        self.assertTrue((mask[0]==1).all())
        self.assertTrue((mask[1]==4).all())
        self.assertEqual(mask[2,2],2)
        self.assertTrue((mask[3]==0).all())
        pl={'kind':2,'values':[[0,10,20] for _ in range(278)]}
        pl['values'][0]=[-1,0,20]
        self.assertEqual(extract.field_arrays(pl,3,'int32')[1][0,0],4)

    def test_journal_resume_ownership_and_truncation(self):
        with tempfile.TemporaryDirectory() as directory:
            path=pathlib.Path(directory)/'journal.jsonl'
            header={'kind':'header','source':'original'}
            journal=extract.Journal(path,False,header)
            journal.append({'kind':'request-reserved','maximumBytes':4})
            journal.stream.close()
            resumed=extract.Journal(path,True,header)
            self.assertEqual(len(resumed.events),2)
            resumed.stream.close()
            with self.assertRaises(ValueError):
                extract.Journal(path,True,{'kind':'header','source':'foreign'})
            with path.open('ab') as stream:
                stream.write(b'{')
            with self.assertRaises(ValueError):
                extract.Journal(path,True,header)

    def test_wrong_drive_rejected_before_creation(self):
        with self.assertRaises(ValueError):
            extract.validate_destination(pathlib.Path('C:/BioLens-Verification-Archive/ancestry-mixture-sgdp-full23770-v1'))


if __name__=='__main__':
    unittest.main()
