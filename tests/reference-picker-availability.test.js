import test from 'node:test';
import assert from 'node:assert/strict';
import {referencePickerAvailability} from '../shared/reference-picker-availability.js';

const facts={assembly:'hg38',catalogAssembly:null,sequences:[],status:{assembly:'hg38',status:'pending'},historyIndex:null};
test('missing catalog has truthful loading/failure/empty response reasons and only an existing retry opportunity',()=>{
 assert.deepEqual(referencePickerAvailability(facts),{disabled:true,reason:'Loading chromosome metadata for hg38. Reference chromosome controls are unavailable.',canRetry:false});
 for(const status of ['failed','unavailable','ready']){const result=referencePickerAvailability({...facts,catalogAssembly:'hg38',status:{assembly:'hg38',status,error:status==='failed'?'SIMULATED failure':null}});assert.equal(result.disabled,true);assert.equal(result.canRetry,true);assert.ok(result.reason);if(status==='ready')assert.match(result.reason,/response contains no reference sequences/);}
 const mismatch=referencePickerAvailability({...facts,status:{assembly:'hg19',status:'failed'}});assert.equal(mismatch.canRetry,false);assert.match(mismatch.reason,/Loading.*hg38/);
 const missing=referencePickerAvailability({...facts,status:{assembly:'hg38',status:'ready'}});assert.equal(missing.canRetry,false);assert.match(missing.reason,/not available yet/);
 assert.equal(referencePickerAvailability({...facts,status:{assembly:'hg38',status:'unknown'}}).canRetry,false);
});
test('current known sizes remain browseable during refresh or failure; custom/history cannot acquire a retry route',()=>{
 for(const status of ['pending','failed','ready'])assert.deepEqual(referencePickerAvailability({...facts,catalogAssembly:'hg38',sequences:[{name:'chr1',size:100}],status:{assembly:'hg38',status}}),{disabled:false,reason:null,canRetry:false});
 for(const patch of [{assembly:'custom'},{historyIndex:0}]){const result=referencePickerAvailability({...facts,...patch});assert.equal(result.disabled,true);assert.equal(result.canRetry,false);assert.ok(result.reason);}
});
