import React from 'react';
import {analysisCoordinatePresentation} from '../shared/analysis-coordinate-presentation.js';
export function analysisCoordinateLabel(record,options){return analysisCoordinatePresentation(record,options).label;}
export function NativeAnalysisCoordinates({record,source,coordinates,domain,label='Native coordinates'}){
 const presentation=analysisCoordinatePresentation(record,{source,coordinates,domain});
 return <details className="analysis-native-coordinates"><summary>{label}</summary><p>{presentation.native}</p></details>;
}
