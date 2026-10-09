import {parseImport} from '../shared/import-format.js';
self.onmessage=({data})=>{
  try{self.postMessage({id:data.id,result:parseImport(data.text,data.options)});}
  catch(error){self.postMessage({id:data.id,error:error.message||'Import validation failed.'});}
};
