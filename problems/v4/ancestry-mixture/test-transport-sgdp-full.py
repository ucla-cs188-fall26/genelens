import importlib.util
import pathlib
import threading
import unittest

spec=importlib.util.spec_from_file_location('full',pathlib.Path(__file__).with_name('transport-sgdp-full.py'))
full=importlib.util.module_from_spec(spec)
spec.loader.exec_module(full)


class PersistentBatches(unittest.TestCase):
    def test_workers_reused_and_batches_bounded(self):
        created=[]
        lock=threading.Lock()
        class Response:
            status=206
            def getheader(self,key):
                return {'ETag':'pinned','Content-Range':'bytes 0-3/100'}[key]
            def read(self,count):
                return b'1234'
            def close(self):
                pass
        class Connection:
            def __init__(self):
                with lock:
                    created.append(self)
                self.closed=False
            def request(self,*args,**kwargs):
                pass
            def getresponse(self):
                return Response()
            def close(self):
                self.closed=True
        budget=full.Budget(157,35504604,lambda event:None)
        pool=full.Pool(budget,Connection)
        for _ in range(20):
            self.assertEqual(pool.map(lambda task:pool.fetch('1',0,3,'pinned',100),[0,1]),[b'1234',b'1234'])
        self.assertLessEqual(len(created),2)
        self.assertEqual(budget.requests,197)
        with self.assertRaises(ValueError):
            pool.map(lambda task:None,[0,1,2])
        pool.close()
        self.assertTrue(all(connection.closed for connection in created))


if __name__=='__main__':
    unittest.main()
