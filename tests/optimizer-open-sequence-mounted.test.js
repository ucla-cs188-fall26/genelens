import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {initialState} from '../shared/model.js';
import {tools} from '../shared/examples.js';

test('all18 actual optimizer controls explain unsupported open-sequence handoff before mutation',async()=>{
  const previous=globalThis.localStorage,storage=new Map();
  globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  const supported=new Set(['population-crispr','crispr','minimal-guides','multiplex-crispr','primer','multiplex-pcr','codon','motif']);
  try{
    assert.equal(tools.length,18);
    for(const [kind] of tools){
      const requests=[],errors=[];
      await mountedProviderUI('OptimizationPanel.jsx',{workspaceId:'handoff-'+kind,annotationUserId:'handoff-actor',state:{...initialState(),sequence:'ACGT',reference:'ACGT',genome:'custom',chrom:'SIMULATED'},selection:{start:1,end:3},transcript:{status:'ready',cds:'ATG'},onError:error=>errors.push(error)},
        {initialFields:{kind},api:(path,body)=>{requests.push({path,body});return Promise.resolve(path.includes('metadata')?{}:[]);},download(){},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
          const button=f.find(node=>node.type==='button'&&text(node).includes('Use open sequence'));
          assert.ok(button,kind+' retains an inspectable handoff control');
          assert.equal(!!button.props.disabled,!supported.has(kind),kind+' capability follows actual handoff semantics');
          if(!supported.has(kind)){
            const reason=f.find(node=>node.props?.['aria-label']==='Open sequence applicability');
            assert.match(text(reason),/structured|import|JSON/i,kind+' gives visible next-step guidance');
            const count=requests.length;await f.act(async()=>button.props.onClick());
            assert.equal(requests.length,count,'literal disabled callback cannot issue requests');
            assert.deepEqual(errors,[],'unsupported capability is explained without an error action');
          }
        });
    }
  }finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
