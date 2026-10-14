import importlib.util
import pathlib
import unittest
import numpy as np

spec=importlib.util.spec_from_file_location('panel',pathlib.Path(__file__).with_name('native-panel-candidate.py'))
panel=importlib.util.module_from_spec(spec); spec.loader.exec_module(panel)

class PanelTests(unittest.TestCase):
    def fixture(self,n=30):
        samples={}
        for group in panel.GROUPS:
            for i in range(n):
                source='SGDP' if group==panel.GROUPS[-1] else '1KG'
                name=f'{source}:{group}:{i:03}'
                samples[name]={'source':'SGDP' if group==panel.GROUPS[-1] else '1KG',
                               'group':group,'population':group,'region':'America' if group==panel.GROUPS[-1] else 'Other'}
        return samples
    def test_components_permutation_and_minimum(self):
        samples=self.fixture(); components=[[name] for name in samples]
        result=panel.partitions(samples,components,list(samples),panel.protocol.PROPOSED)
        reverse=panel.partitions(samples,components[::-1],list(samples)[::-1],panel.protocol.PROPOSED)
        self.assertEqual(result,reverse)
        with self.assertRaises(ValueError): panel.partitions(samples,[list(samples)],list(samples),panel.protocol.PROPOSED)
    def test_bridge_background_and_eligible_selection(self):
        samples=self.fixture(); names=sorted(samples)
        samples['SGDP:background']={'source':'SGDP','group':'Other','population':'Other','region':'Other'}
        components=[[names[0],'SGDP:background',names[1]]]+[[name] for name in names[2:]]
        result=panel.partitions(samples,components,names,panel.protocol.PROPOSED)
        chosen=sum(result['representatives'].values(),[])
        self.assertIn(names[0],chosen); self.assertNotIn(names[1],chosen); self.assertNotIn('SGDP:background',chosen)
    def test_train_only_ld_windows_and_priors(self):
        samples=self.fixture(10); ids=sorted(samples)
        matrix=np.zeros((len(ids),3),dtype=np.uint8)
        matrix[::2,:]=2
        sites=[('1',0,'A','G'),('1',499999,'A','G'),('1',500000,'A','G')]
        result=panel.train_panel(matrix,sites,ids,ids,samples,panel.protocol.PROPOSED)
        self.assertEqual(result['retained'],[0,2])
        extra={'source':'1KG','group':'EUR','population':'EUR','region':'Other'}
        samples['CAL']=extra
        expanded=np.vstack([matrix,np.ones((1,3),dtype=np.uint8)])
        before=panel.frequencies(expanded,ids+['CAL'],ids,samples,[0],panel.protocol.PROPOSED)
        expanded[-1]=4
        self.assertEqual(before,panel.frequencies(expanded,ids+['CAL'],ids,samples,[0],panel.protocol.PROPOSED))
        self.assertEqual(result,panel.train_panel(expanded,sites,ids,ids+['CAL'],samples,panel.protocol.PROPOSED))
        self.assertEqual(set(before['models']),{'jeffreys','train-pooled-prior-lambda1'})
    def test_excluded_admixed_sources(self):
        self.assertIsNone(panel.basis({'source':'1KG','group':'AFR','population':'ACB'}))
        self.assertIsNone(panel.basis({'source':'1KG','group':'AMR','population':'MXL'}))
    def test_duplicates_markers_site_order_and_train_coverage(self):
        samples=self.fixture(10); ids=sorted(samples)
        matrix=np.zeros((len(ids),2),dtype=np.uint8); matrix[::2]=2
        sites=[('2',0,'A','G'),('10',0,'A','G')]
        self.assertEqual(panel.train_panel(matrix,sites,ids,ids,samples,panel.protocol.PROPOSED)['retained'],[0,1])
        for train in (ids+[ids[0]],ids[::-1]):
            with self.assertRaises(ValueError): panel.train_panel(matrix,sites,train,ids,samples,panel.protocol.PROPOSED)
        for markers in ([-1],[True],[0,0],[1,0]):
            with self.assertRaises(ValueError): panel.frequencies(matrix,ids,ids,samples,markers,panel.protocol.PROPOSED)
        for badsites in ([sites[1],sites[0]],[('2',True,'A','G'),sites[1]]):
            with self.assertRaises(ValueError): panel.train_panel(matrix,badsites,ids,ids,samples,panel.protocol.PROPOSED)
        matrix[0,0]=3
        result=panel.train_panel(matrix,sites,ids,ids,samples,panel.protocol.PROPOSED)
        self.assertEqual(result['retained'],[1])
        self.assertEqual(result['rejected'][0]['called'],9)
    def test_background_cannot_influence_pooled_prior(self):
        samples=self.fixture(10); ids=sorted(samples)
        samples['BACKGROUND']={'source':'SGDP','group':'Other','population':'Other','region':'Other'}
        ids=sorted(ids+['BACKGROUND']); matrix=np.zeros((len(ids),1),dtype=np.uint8)
        with self.assertRaises(ValueError):
            panel.frequencies(matrix,ids,ids,samples,[0],panel.protocol.PROPOSED)
        with self.assertRaises(ValueError):
            panel.train_panel(matrix,[('1',0,'A','G')],ids,ids,samples,panel.protocol.PROPOSED)

if __name__=='__main__': unittest.main()
