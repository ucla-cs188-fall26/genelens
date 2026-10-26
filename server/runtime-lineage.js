import {buildLineage} from './build-lineage.js';
import {markStartupStage} from './startup-diagnostic.js';
markStartupStage('lineage-begin');
globalThis[Symbol.for('biolens.application-lineage')]=buildLineage();
markStartupStage('lineage-end');
