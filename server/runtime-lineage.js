import {buildLineage} from './build-lineage.js';
globalThis[Symbol.for('biolens.application-lineage')]=buildLineage();
