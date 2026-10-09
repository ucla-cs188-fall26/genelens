import test from 'node:test';
import assert from 'node:assert/strict';
import {persistentAnalysisSettings,requestAnalysisLayer,executionLayerControls} from '../shared/local-analysis-preferences.js';

test('saved preferences retain pause but never replay old execution commands',()=>{
  const settings={motifs:true,layers:{motifs:{paused:true,runNonce:9,runOwner:'a'}}};
  const saved=JSON.parse(JSON.stringify(persistentAnalysisSettings(settings)));
  assert.deepEqual(saved.layers.motifs,{paused:true});
  assert.equal(settings.layers.motifs.runNonce,9);
  assert.deepEqual(executionLayerControls(saved,{owner:null,nonces:{}},'a').motifs,{paused:true,runNonce:0});
});
test('manual execution belongs only to the requesting workspace and selected layer',()=>{
  const first=requestAnalysisLayer({owner:null,nonces:{}},'a','motifs');
  const second=requestAnalysisLayer(first,'a','motifs');
  assert.equal(executionLayerControls({},second,'a').motifs.runNonce,2);
  assert.equal(executionLayerControls({},second,'b').motifs.runNonce,0);
  const other=requestAnalysisLayer(second,'b','guides');
  assert.equal(executionLayerControls({},other,'b').motifs.runNonce,0);
  assert.equal(executionLayerControls({},other,'b').guides.runNonce,1);
  assert.equal(executionLayerControls({},other,'a').motifs.runNonce,0);
  assert.throws(()=>requestAnalysisLayer(first,'a','external-submit'),/Unknown/);
});
