import importlib.util
import pathlib
import threading
import time
import unittest

spec=importlib.util.spec_from_file_location('transport',pathlib.Path(__file__).with_name('transport-sgdp-v2.py'))
transport=importlib.util.module_from_spec(spec)
spec.loader.exec_module(transport)


class ParallelTransport(unittest.TestCase):
    def test_atomic_limit_failure_reserved_and_no_extra_requests(self):
        events=[]
        budget=transport.Budget(0,0,events.append,request_cap=3,byte_cap=12)
        def reserve(_):
            try:
                budget.reserve('1',0,3)
                return True
            except ValueError:
                return False
        pool=transport.Pool(budget)
        self.assertEqual(sum(pool.map(reserve,range(20))),3)
        self.assertEqual((budget.requests,budget.bytes),(3,12))
        self.assertEqual(len(events),3)
        for chromosome,start,end in (('../private',0,3),('1',0,1048576),('1',-1,3)):
            with self.assertRaises(ValueError):
                budget.reserve(chromosome,start,end)
        self.assertEqual(len(events),3)

    def test_two_inflight_and_failedHTTP_charged(self):
        active,maximum=0,0
        lock=threading.Lock()
        class Response:
            status=206
            def getheader(self,key):
                return {'ETag':'pinned','Content-Range':'bytes 0-3/100'}[key]
            def read(self,limit):
                nonlocal active,maximum
                with lock:
                    active+=1
                    maximum=max(maximum,active)
                time.sleep(.01)
                with lock:
                    active-=1
                return b'1234'
            def close(self):
                pass
        class Connection:
            def request(self,*args,**kwargs):
                pass
            def getresponse(self):
                return Response()
            def close(self):
                pass
        events=[]
        budget=transport.Budget(141,23491865,events.append)
        pool=transport.Pool(budget,Connection)
        results=pool.map(lambda _:pool.fetch('1',0,3,'pinned',100),range(8))
        self.assertEqual(results,[b'1234']*8)
        self.assertEqual(maximum,2)
        self.assertLessEqual(len(pool.connections),2)
        with self.assertRaises(ValueError):
            pool.fetch('1',0,3,'different',100)
        self.assertEqual(budget.requests,150)
        self.assertEqual(budget.bytes,23491865+36)
        with self.assertRaises(ValueError):
            pool.fetch('1',0,100,'pinned',100)
        self.assertEqual(budget.requests,150)
        pool.close()


if __name__=='__main__':
    unittest.main()
