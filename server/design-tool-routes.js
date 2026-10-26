import {assertCodonOptimizerEligibility} from '../shared/codon-optimizer-eligibility.js';
// Bootstrap retains middleware/route ordering; importing does not register routes.
export function installDesignToolRoutes(app,{authorize,limited,discoverGuides,primerCandidates,executeSolver,workspace,optimizationExecutionContext,dispatchComputation,save}){
  app.post("/api/guides", authorize, (req, res) =>
    res.json(discoverGuides(req.body.sequence,req.body.offset,req.body.target,req.body.chrom)),
  );
  app.post("/api/primers", authorize, (req, res) =>
    res.json(primerCandidates(req.body)),
  );
  app.post("/api/optimize/:kind", authorize, limited, async (req, res) => {
    const {computation,...input}=req.body;
    if(req.params.kind==='codon')assertCodonOptimizerEligibility(input);
    if(!computation?.workspaceId){
      if(computation?.trigger && computation.trigger!=='user') throw Object.assign(new Error('Policy computation requires an owning workspace.'),{status:400});
      return res.json(await executeSolver(req.params.kind,input));
    }
    const contextReq=Object.create(req);contextReq.params={id:computation.workspaceId};
    const w=workspace(contextReq);
    const context=optimizationExecutionContext(w.state);
    res.json(await dispatchComputation({workspace:w,userId:req.auth.userId,action:'optimization',provider:'local-optimizer',input:{kind:req.params.kind,input},context,invocation:computation.invocation,dispatchContext:context,authorization:computation,persist:()=>save({workspaceIds:[w.id]}),execute:()=>executeSolver(req.params.kind,input)}));
  });
}
