import {readFile} from 'node:fs/promises';
// Compile the actual small presentation child under each existing fixture's
// native host/capture factory, retaining all source labels and native details.
// No callback, scientific mapper, eligibility guard or return value is stubbed.
const file=new URL('../../src/AnalysisCoordinatePresentation.jsx',import.meta.url),source=await readFile(file,'utf8');
const body=source.replace(/^import .*;\r?\n/gm,'');
export const automaticCoordinateFixtureImports=`import {analysisCoordinatePresentation} from ${JSON.stringify(new URL('../../shared/analysis-coordinate-presentation.js',import.meta.url).href)};import {secondaryPointerActivation,framingActivation} from ${JSON.stringify(new URL('../../shared/platform-shortcuts.js',import.meta.url).href)};${body}`;
