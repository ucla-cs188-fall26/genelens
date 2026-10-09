import { runAutomaticAnalysis } from '../shared/automatic-analysis.js';
const cache=new Map();
self.onmessage = ({data}) => {
  try { self.postMessage({id:data.id,key:data.key,result:runAutomaticAnalysis(data.input,cache)}); }
  catch(error) { self.postMessage({id:data.id,key:data.key,error:error.message}); }
};
