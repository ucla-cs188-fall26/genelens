import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceSourceVersionConflict} from '../src/evidence-source-track.js';

test('raw source version boundary distinguishes definite conflict from unverified metadata',()=>{
 const v1={sourceVersion:'v1',sourceVersions:['v1'],versionStatus:'consistent'};
 assert.equal(evidenceSourceVersionConflict(v1,{...v1}),false);
 assert.equal(evidenceSourceVersionConflict(v1,{sourceVersion:'v2',sourceVersions:['v2'],versionStatus:'consistent'}),true);
 assert.equal(evidenceSourceVersionConflict(v1,{sourceVersion:'v1',sourceVersions:['v1','v2']}),true);
 assert.equal(evidenceSourceVersionConflict(v1,{versionStatus:'conflicting'}),true);
 assert.equal(evidenceSourceVersionConflict(v1,{sourceVersion:'v2',versionStatus:'unverified'}),true,'an explicit different observed version is a conflict even while completeness is unverified');
 assert.equal(evidenceSourceVersionConflict(v1,{sourceVersions:['v2'],versionStatus:'unverified'}),true);
 assert.equal(evidenceSourceVersionConflict(v1,{sourceVersion:'not supplied',versionStatus:'unverified'}),false,'missing is not proof of an equal or different version');
 assert.equal(evidenceSourceVersionConflict({...v1,versionStatus:'unverified'},{sourceVersion:'v2',versionStatus:'consistent'}),false);
 assert.equal(evidenceSourceVersionConflict(v1,{...v1,sourceVersions:['v1','v1']}),false);
});
