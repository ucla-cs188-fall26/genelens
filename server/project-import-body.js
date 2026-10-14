import express from 'express';
import {ARCHIVE_LIMITS,isLargeProjectArchive} from '../shared/archive-format.js';
export function projectImportBody(authorize){
 const parse=express.json({limit:ARCHIVE_LIMITS.bytes,verify(req,_res,buffer){req.projectArchiveBodyBytes=buffer.length;}});
 return (req,res,next)=>{
  if(req.method!=='POST'||req.path!=='/api/workspaces/import')return next();
  authorize(req,res,()=>parse(req,res,error=>{if(error)return next(error);if(req.projectArchiveBodyBytes>10_000_000&&!isLargeProjectArchive(req.body))return next(Object.assign(Error('Only schema2/3 project archives support bodies above10MB.'),{status:413}));next();}));
 };
}
