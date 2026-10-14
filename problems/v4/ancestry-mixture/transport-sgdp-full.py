"""Persistent max2workers wrapper for reviewed transportv2; boundedbatch API."""
import importlib.util
import pathlib
from concurrent.futures import ThreadPoolExecutor

spec=importlib.util.spec_from_file_location('v2',pathlib.Path(__file__).with_name('transport-sgdp-v2.py'))
v2=importlib.util.module_from_spec(spec)
spec.loader.exec_module(v2)
Budget=v2.Budget


class Pool(v2.Pool):
    def __init__(self,budget,connection_factory=None):
        super().__init__(budget,connection_factory)
        self.executor=ThreadPoolExecutor(max_workers=2)

    def map(self,function,tasks):
        tasks=list(tasks)
        if len(tasks)>2:
            raise ValueError('Fullstream batch at most2payloads')
        return list(self.executor.map(function,tasks))

    def close(self):
        self.executor.shutdown(wait=True)
        super().close()
