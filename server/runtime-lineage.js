import {buildLineageAsync} from './build-lineage-async.js';
import {markStartupStage} from './startup-diagnostic.js';
markStartupStage('lineage-begin');
globalThis[Symbol.for('biolens.application-lineage')]=await buildLineageAsync();
markStartupStage('lineage-end');
