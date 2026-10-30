import path from 'node:path';

export function installModelRoutes(app,{authorize,limited,workspace,progress,reconcileComputationJob,save,cancelTraining,recordModelEvent,dispatchComputation,startTraining,runPretrainedRecorded,broadcast,generate,checkpointDirectory}){
app.get("/api/workspaces/:id/models", authorize, async (req, res) => {
  const w=workspace(req), models=progress(w.state.models || []);
  let changed=false; for(const model of models) changed=reconcileComputationJob(w,model)||changed;
  if(changed) await save({workspaceIds:[w.id]});
  // Workspace model observations are shared; computation policies and full run
  // inputs remain actor-private. Display the actual submitter when the owning
  // training ledger knows it, rather than guessing from the requesting actor.
  const owners=new Map();for(const run of w.computationRuns||[])if(run.action==='training'&&typeof run.jobId==='string'&&typeof run.userId==='string'&&run.userId)owners.set(run.jobId,run.userId);
  res.json(models.map(model=>owners.has(model.id)?{...model,userId:owners.get(model.id)}:model));
});
app.post('/api/workspaces/:id/models/:modelId/cancel',authorize,limited,async(req,res)=>{
  const w=workspace(req),run=w.computationRuns?.find(item=>item.action==='training'&&item.jobId===req.params.modelId);
  const model=w.state.models?.find(item=>item.id===req.params.modelId);
  if(!model)return res.status(404).json({error:'Training job not found.'});
  if(w.owner!==req.auth.userId&&run?.userId!==req.auth.userId)return res.status(403).json({error:'Only the submitter or workspace owner can cancel this job.'});
  if(['complete','completed','failed','cancelled','interrupted'].includes(model.status))return res.json(model);
  res.json(await cancelTraining(w.id,model.id,job=>recordModelEvent(w,req.auth.user,'training',structuredClone(job))));
});
app.post("/api/workspaces/:id/train", authorize, limited, async (req, res) => {
  const w = workspace(req),
    user = req.auth.user;
  const {computation,...input}=req.body;
  const job = await dispatchComputation({workspace:w,userId:req.auth.userId,action:'training',provider:'local-training',input,authorization:computation,persist:()=>save({workspaceIds:[w.id]}),execute:async()=>{
    const created=await startTraining(w.id,input,completed=>recordModelEvent(w,user,'training',completed),update=>{
      if(reconcileComputationJob(w,update))save({workspaceIds:[w.id]}).catch(error=>console.error('Could not persist training progress:',error.message));
    });
    await recordModelEvent(w,user,'training',{...created,status:'loading'}); return {...created,status:'loading'};
  }});
  res.status(202).json(job);
});
app.post("/api/workspaces/:id/pretrained-generate", authorize, limited, async (req, res) => {
  const w = workspace(req);
  res.json(await runPretrainedRecorded({workspace:w,user:req.auth.user,body:req.body,persist:()=>save({workspaceIds:[w.id]}),broadcast:message=>broadcast(w.id,message)}));
});
app.post(
  "/api/workspaces/:id/generate",
  authorize,
  limited,
  async (req, res) => {
    const w = workspace(req),
      model = progress(w.state.models || []).find(
        (m) => m.id === req.body.modelId,
      );
    if (!model) throw new Error("Training run not found.");
    const {computation,...input}=req.body;
    const result = await dispatchComputation({workspace:w,userId:req.auth.userId,action:'generation',provider:'local-generation',input,authorization:computation,persist:()=>save({workspaceIds:[w.id]}),execute:async()=>{
      const recordedInput=structuredClone(input),generated=await generate(w.id,model,input);
      await recordModelEvent(w,req.auth.user,'generation',{...generated,modelId:model.id,input:recordedInput});return generated;
    }});
    res.json(result);
  },
);
app.get(
  "/api/workspaces/:id/models/:modelId/:file",
  authorize,
  async (req, res) => {
    const w = workspace(req),
      model = (w.state.models || []).find((m) => m.id === req.params.modelId);
    if (
      !model ||
      ![
        "adapter_model.safetensors",
        "adapter_config.json",
        "metrics.json",
        "dataset.json",
      ].includes(req.params.file)
    )
      return res.status(404).json({ error: "Artifact not found." });
    res.download(
      path.join(checkpointDirectory(w.id, model.id), req.params.file),
    );
  },
);
}
