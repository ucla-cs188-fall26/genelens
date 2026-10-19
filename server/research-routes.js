export function installWorkspaceResearchRoutes(app,{authorize,limited,workspace,cancelResearch,dispatchComputation,save,runResearch}){
app.post("/api/workspaces/:id/research/:runId/cancel", authorize, async (req, res) => {
  const w = workspace(req); res.json(await cancelResearch(w.id, req.params.runId));
});
app.post("/api/workspaces/:id/research/:kind", authorize, limited, async (req, res) => {
  const w = workspace(req);
  res.json(await dispatchComputation({workspace:w,userId:req.auth.userId,action:'research',provider:'local-research',input:{kind:req.params.kind,input:req.body.input},authorization:{...req.body.computation,requestId:req.body.runId},persist:()=>save({workspaceIds:[w.id]}),execute:()=>runResearch(req.params.kind,req.body.input,{workspaceId:w.id,runId:req.body.runId})}));
});
}

export function installResearchArtifactRoutes(app,{authorize,limited,researchArtifacts,artifactPath,runResearch}){
app.get("/api/research/artifacts", authorize, async (req, res) =>
  res.json(await researchArtifacts()),
);
app.get("/api/research/artifacts/:file", authorize, async (req, res) =>
  res.sendFile(await artifactPath(req.params.file)),
);
app.get("/api/research/artifact-sets/:set/:file", authorize, async (req, res) =>
  res.sendFile(await artifactPath(req.params.file,req.params.set)),
);
app.post("/api/research/:kind", authorize, limited, async (req, res) =>
  res.json(await runResearch(req.params.kind, req.body)),
);
}
