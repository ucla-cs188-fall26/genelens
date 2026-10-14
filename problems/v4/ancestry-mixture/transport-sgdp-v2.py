"""Separate physicaltransportv2: bounded1MiB ranges, atomicbudget, max2TLS."""
import http.client
import threading
from concurrent.futures import ThreadPoolExecutor


class Budget:
    def __init__(self,prior_requests,prior_bytes,append,request_cap=45000,byte_cap=8589934592):
        self.requests,self.bytes=prior_requests,prior_bytes
        self.request_cap,self.byte_cap,self.append=request_cap,byte_cap,append
        self.lock=threading.Lock()

    def reserve(self,chromosome,start,end):
        if chromosome not in tuple(map(str,range(1,23))) or type(start) is not int or type(end) is not int or not 0<=start<=end or end-start+1>1048576:
            raise ValueError('Fixedhost chromosome/1MiB range bounds')
        with self.lock:
            if self.requests>=self.request_cap or self.bytes+end-start+1>self.byte_cap:
                raise ValueError('Atomicglobalrequest/bytecap exhausted')
            self.requests+=1
            self.bytes+=end-start+1
            self.append({'kind':'request-reserved','chromosome':chromosome,'start':start,'end':end,
                         'chargedBytes':end-start+1,'aggregateRequests':self.requests,'aggregateChargedBytes':self.bytes})


class Pool:
    def __init__(self,budget,connection_factory=None):
        self.budget=budget
        self.factory=connection_factory or (lambda:http.client.HTTPSConnection('sharehost.hms.harvard.edu',timeout=30))
        self.local=threading.local()
        self.connections=[]
        self.lock=threading.Lock()

    def fetch(self,chromosome,start,end,etag,total):
        if end>=total:
            raise ValueError('Rangeoutsidepinnedsource')
        self.budget.reserve(chromosome,start,end)
        if not hasattr(self.local,'connection'):
            self.local.connection=self.factory()
            with self.lock:
                self.connections.append(self.local.connection)
        connection=self.local.connection
        path=f'/genetics/reich_lab/sgdp/phased_data2021/chr.sgdp.pub.{chromosome}.bcf'
        connection.request('GET',path,headers={'Range':f'bytes={start}-{end}','If-Match':etag,'Accept-Encoding':'identity'})
        response=connection.getresponse()
        try:
            if response.status!=206 or response.getheader('ETag')!=etag or response.getheader('Content-Range')!=f'bytes {start}-{end}/{total}':
                raise ValueError('Exact206/pinnedETag/total required')
            raw=response.read(end-start+2)
            if len(raw)!=end-start+1:
                raise ValueError('Exactbodylengthrequired')
            return raw
        finally:
            response.close()

    def map(self,function,tasks):
        with ThreadPoolExecutor(max_workers=2) as executor:
            return list(executor.map(function,tasks))

    def close(self):
        for connection in self.connections:
            connection.close()
