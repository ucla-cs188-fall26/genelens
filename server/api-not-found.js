/** Unknown API routes must not masquerade as successful SPA documents. */
export function apiNotFound(req,res,next){
  if(req.path==='/api'||req.path.startsWith('/api/'))return res.status(404).json({error:'API endpoint not found.'});
  next();
}
